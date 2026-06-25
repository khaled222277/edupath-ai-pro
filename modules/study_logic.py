import os, json, shutil, fitz, ollama, re, random
from langchain_community.document_loaders import PyPDFLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_chroma import Chroma
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_ollama import ChatOllama
from langchain_core.prompts import ChatPromptTemplate, MessagesPlaceholder
from langchain_core.output_parsers import StrOutputParser
from langchain_core.messages import HumanMessage, AIMessage
from flashrank import Ranker, RerankRequest

class StudyCoach:
    def __init__(self):
        # Lower temperature reduces hallucinations.
        self.llm = ChatOllama(model="llama3", temperature=0.0)
        self.embeddings = HuggingFaceEmbeddings(model_name="paraphrase-multilingual-MiniLM-L12-v2", model_kwargs={'device': 'cpu'})
        self.ranker = Ranker()
        self.persist_directory = "data/chroma_db"
        self.img_dir = os.path.abspath("data/uploads/images")
        self.vector_db = None
        self.chat_history = []
        self.processed_filenames = set()

    def ingest_multiple_pdfs(self, file_paths):
        # Prevent Duplicates
        unique_paths = [p for p in file_paths if os.path.basename(p) not in self.processed_filenames]
        if not unique_paths: return "⚠️ No new files detected."
        
        if os.path.exists(self.img_dir): shutil.rmtree(self.img_dir)
        os.makedirs(self.img_dir, exist_ok=True)

        all_docs = []
        for path in unique_paths:
            loader = PyPDFLoader(path)
            all_docs.extend(loader.load())
            self.extract_images(path)
            self.processed_filenames.add(os.path.basename(path))

        texts = RecursiveCharacterTextSplitter(chunk_size=800, chunk_overlap=100).split_documents(all_docs)
        self.vector_db = Chroma.from_documents(documents=texts, embedding=self.embeddings, persist_directory=self.persist_directory)
        return f"✅ Analyzed {len(unique_paths)} new file(s)."

    def ask_tutor(self, question, force_language=None):
        if not self.vector_db: return "Please upload files first."
        
        # 1. GREETING DETECTION
        greetings = ["hi", "hello", "hey", "مرحباً", "كيف حالك"]
        if any(g in question.lower() for g in greetings) and len(question.split()) < 3:
            if force_language == "ar":
                return "مرحباً! أنا مُعلّمك الأكاديمي بالذكاء الاصطناعي. قمتُ بتحليل ملفاتك وأنا جاهز لمساعدتك. ما السؤال الذي تريد طرحه؟"
            return "Hello! I am your AI Academic Tutor. I have analyzed your documents and I am ready to help you study. What would you like to know?"

        # 2. RETRIEVAL
        docs = self.vector_db.similarity_search(question, k=10)
        passages = [{"id": i, "text": f"SOURCE: [{os.path.basename(d.metadata['source'])}] | {d.page_content}"} for i, d in enumerate(docs)]
        rerank_results = self.ranker.rerank(RerankRequest(query=question, passages=passages))
        top_context = "\n\n".join([r['text'] for r in rerank_results[:3]])
        lang_rule = (
            "Answer in Arabic ONLY if the user explicitly requested Arabic."
            if force_language is None
            else ("Answer in Arabic." if force_language == "ar" else "Answer in English.")
        )
        if force_language == "ar":
            lang_rule += " Translate important terms into Arabic; if a technical term must remain in English, add Arabic explanation and keep the English term in parentheses once."
        
        prompt = ChatPromptTemplate.from_messages([
            ("system", f"""You are a professional Academic Tutor.
RULES (critical):
1) Use ONLY the provided Context. If the answer is not in Context, say you cannot find it in the uploaded PDFs.
2) Cite sources as [Filename.pdf] using the SOURCE brackets in the context.
3) {lang_rule}
4) Keep the answer concise and accurate. Do NOT invent facts, definitions, numbers, or examples.
5) If the user asks for definitions not in the PDF, respond with: "Not found in the uploaded PDFs."

Context:
{{context}}"""),
            MessagesPlaceholder(variable_name="history"),
            ("human", "{input}")
        ])

        res = (prompt | self.llm | StrOutputParser()).invoke({"input": question, "context": top_context, "history": self.chat_history})
        res = re.sub(r'[^\x00-\x7F\u0600-\u06FF\s\.,!?\(\)\[\]]+', '', res) # Clean
        self.chat_history.append(HumanMessage(content=question))
        self.chat_history.append(AIMessage(content=res))
        return res

    def extract_images(self, path):
        try:
            doc = fitz.open(path)
            for i in range(len(doc)):
                for img_idx, img in enumerate(doc.get_page_images(i)):
                    base = doc.extract_image(img[0])
                    # ULTRA FILTER: Prevents text-headers and small icons
                    # Width > 300 AND Height > 150 AND Aspect Ratio not too thin
                    if base["width"] > 300 and base["height"] > 150:
                        ratio = base["width"] / base["height"]
                        if 0.5 < ratio < 3.0: # Prevents banners and lines
                            with open(os.path.join(self.img_dir, f"v_{random.getrandbits(24)}.png"), "wb") as f:
                                f.write(base["image"])
        except: pass

    def describe_chart(self, img_path):
        try:
            res = ollama.generate(model='llava', prompt='Describe this diagram for a student:', images=[img_path])
            return res['response']
        except: return "Vision processing failed."

    def generate_quiz(self, count=3, in_arabic=False):
        if not self.vector_db: return None
        all_data = self.vector_db.get()['documents']
        context = " ".join(random.sample(all_data, min(len(all_data), 5)))
        lang = "Arabic" if in_arabic else "English"
        script_rule = ""
        if in_arabic:
            script_rule = (
                "Write the question, all options, and the answer in Arabic script only. "
                "Do NOT use any Latin/English letters at all."
            )
        prompt = f"""
You are creating a multiple-choice quiz from the provided Context ONLY.
Language: {lang}
Count: {count}
{script_rule}

Return ONLY valid JSON (no markdown, no extra text) as a list of exactly {count} objects with this schema:
{{
  "question": "string",
  "options": ["A", "B", "C", "D"],
  "answer": "one of the options exactly"
}}

Constraints:
- options must be 4 distinct strings
- answer must match one option exactly
- avoid hallucinations: do not use info outside Context
{("- all text must be Arabic only; remove any English terms" if in_arabic else "")}

Context:
{context}
""".strip()

        def clean_text(s: str) -> str:
            s = str(s or "").strip()
            # Keep Arabic, basic Latin, digits, whitespace, and common punctuation only.
            # This drops Chinese/Cyrillic/garbled characters that sometimes leak from the model.
            s = re.sub(
                r"[^\u0600-\u06FF\u0660-\u0669a-zA-Z0-9\s\.,!?\u061F\u060C\u061B\(\)\[\]\-_/:%]",
                "",
                s,
            )
            s = re.sub(r"\s+", " ", s).strip()
            return s

        def is_bad_placeholder(opt: str) -> bool:
            o = str(opt or "").strip()
            if not o:
                return True
            # Reject placeholders like "Option4", "Option 4", "الخيار 4", etc.
            return bool(re.match(r"^(option|choice|الخيار|خيار)\s*\d+$", o, flags=re.IGNORECASE))

        def is_all_arabic_required(text: str) -> bool:
            if not in_arabic:
                return True
            t = str(text or "")
            # Must contain Arabic letters.
            if not self.is_arabic(t):
                return False
            # Allow short Latin tokens ONLY inside parentheses/brackets, like (SQL) once.
            stripped = re.sub(r"[\(\[].*?[\)\]]", "", t)
            if re.search(r"[A-Za-z]", stripped):
                return False
            paren_latins = re.findall(r"[\(\[]([^)\]]+)[\)\]]", t)
            for seg in paren_latins:
                if re.search(r"[A-Za-z]", seg):
                    if len(seg.strip()) > 10:
                        return False
            return True

        def valid_item(q: str, opts: list[str], ans: str) -> bool:
            if not q or len(q) < 3:
                return False
            if len(opts) != 4:
                return False
            if len(set([o.strip() for o in opts])) != 4:
                return False
            if any(is_bad_placeholder(o) for o in opts):
                return False
            if ans not in opts:
                return False
            if in_arabic:
                if not is_all_arabic_required(q):
                    return False
                if any(not is_all_arabic_required(o) for o in opts):
                    return False
                if not is_all_arabic_required(ans):
                    return False
            return True

        # NOTE: For Arabic, we validate and retry a few times because models sometimes leak Latin
        # or placeholders. We prefer a valid quiz over a failed request.
        for _ in range(8):
            try:
                res = self.llm.invoke(prompt).content
                clean = re.sub(r"```(?:json)?|```", "", res).strip()
                data = json.loads(clean[clean.find("["): clean.rfind("]") + 1])
                normalized = []
                for item in (data or []):
                    q = clean_text(item.get("question") or item.get("q") or "")
                    opts = item.get("options") or item.get("choices") or []
                    opts = [clean_text(o) for o in opts if clean_text(o)]
                    ans = clean_text(item.get("answer") or "")

                    # Hard enforce 4 options only (no padding).
                    if len(opts) != 4:
                        continue
                    if ans not in opts:
                        # If the model returns A/B/C/D labels, map them if possible.
                        if ans.upper() in ["A", "B", "C", "D"]:
                            ans = opts[["A", "B", "C", "D"].index(ans.upper())]
                        else:
                            continue
                    if not valid_item(q, opts, ans):
                        continue

                    normalized.append({"question": q, "options": opts, "answer": ans})
                    if len(normalized) >= count:
                        break
                if len(normalized) == count:
                    return normalized
            except:
                continue

        # Best-effort fallback: if strict Arabic-only fails, allow short Latin tokens in parentheses
        # (still blocks Chinese/Cyrillic/garbled chars and blocks placeholders like "Option 4").
        if in_arabic:
            for _ in range(4):
                try:
                    res = self.llm.invoke(prompt).content
                    clean = re.sub(r"```(?:json)?|```", "", res).strip()
                    data = json.loads(clean[clean.find("["): clean.rfind("]") + 1])
                    normalized = []
                    for item in (data or []):
                        q = clean_text(item.get("question") or item.get("q") or "")
                        opts = item.get("options") or item.get("choices") or []
                        opts = [clean_text(o) for o in opts if clean_text(o)]
                        ans = clean_text(item.get("answer") or "")
                        if len(opts) != 4:
                            continue
                        if ans not in opts:
                            if ans.upper() in ["A", "B", "C", "D"]:
                                ans = opts[["A", "B", "C", "D"].index(ans.upper())]
                            else:
                                continue
                        # Only relax "latin" rule (still needs Arabic + no placeholders)
                        if not q or not self.is_arabic(q):
                            continue
                        if any(is_bad_placeholder(o) for o in opts):
                            continue
                        if len(set([o.strip() for o in opts])) != 4:
                            continue
                        if ans not in opts:
                            continue
                        normalized.append({"question": q, "options": opts, "answer": ans})
                        if len(normalized) >= count:
                            break
                    if len(normalized) == count:
                        return normalized
                except:
                    continue
        return None

    def is_arabic(self, text):
        return bool(re.search(r'[\u0600-\u06FF]', str(text)))