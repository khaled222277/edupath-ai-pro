# EduPath AI Pro

**A multilingual (Arabic / English) Retrieval-Augmented Generation platform that turns university lecture material into an interactive study coach and an AI career mentor — running entirely on a local LLM stack.**

> Built end-to-end in Python with FastAPI, LangChain, ChromaDB, and Llama 3 (via Ollama). Achieves **95% answer relevancy** and **~89% context precision** on RAGAS evaluation.

---

## Why I built this

Students working through dense academic material in two languages (Arabic and English) don't just need search — they need a system that *understands* the material, reasons over it, and can also help them turn that knowledge into a career. EduPath AI Pro does both, while keeping everything private and offline by running the language model locally instead of calling an external API.

---

## Key features

- **Two modes in one platform**
  - *Study Coach* — ask questions about your lecture material and get grounded, source-backed answers.
  - *Career Mentor* — mock-interview simulation and skill-gap analysis based on your own study content.
- **Two-stage retrieval pipeline** — initial vector search followed by **FlashRank re-ranking** for sharper, more relevant context.
- **Vision-aware documents** — **LLaVA** vision model interprets charts and diagrams embedded inside academic PDFs, not just plain text.
- **True multilingual support** — Arabic and English documents are processed simultaneously through multilingual embeddings with no loss of semantic context.
- **Fully local LLM stack** — **Llama 3 via Ollama**, with **quantization** and **on-demand model loading** to cut RAM usage while preserving answer quality. No data leaves the machine.

---

## Architecture

```
                 ┌─────────────────────────────┐
   Documents     │   Ingestion & Processing    │
 (Arabic / EN,   │  • PDF / text parsing       │
  PDFs w/ charts)│  • LLaVA vision for figures │
        │        │  • Multilingual embeddings  │
        ▼        └──────────────┬──────────────┘
                                ▼
                        ┌───────────────┐
                        │   ChromaDB    │   (vector store)
                        └───────┬───────┘
                                ▼
        ┌───────────────────────────────────────────┐
   User │   Stage 1: Vector retrieval (top-k)        │
  query │   Stage 2: FlashRank re-ranking            │
        └───────────────────┬───────────────────────┘
                            ▼
                  ┌──────────────────────┐
                  │  Llama 3 (Ollama)    │  →  grounded answer
                  │  Study / Career mode │     + sources
                  └──────────────────────┘
```

---

## Tech stack

| Layer | Tools |
|-------|-------|
| Language | Python |
| API / backend | FastAPI |
| Orchestration | LangChain |
| Vector database | ChromaDB |
| LLM | Llama 3 (served locally via Ollama) |
| Re-ranking | FlashRank |
| Vision | LLaVA |
| Embeddings | Multilingual embedding model (Arabic + English) |
| Evaluation | RAGAS |

---

## Results

Evaluated with [RAGAS](https://github.com/explodinggradients/ragas) across both study and career query sets:

| Metric | Score |
|--------|-------|
| Answer relevancy | **95%** |
| Context precision | **~89%** |

---

## Getting started

> The steps below are a template — update paths, the repo URL, and any environment variables to match your setup.

### Prerequisites
- Python 3.10+
- [Ollama](https://ollama.com/) installed and running
- Llama 3 pulled locally: `ollama pull llama3`

### Installation

```bash
# 1. Clone the repo
git clone https://github.com/your-username/edupath-ai-pro.git
cd edupath-ai-pro

# 2. Create a virtual environment
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Run the API
uvicorn app.main:app --reload
```

The API is then available at `http://localhost:8000` (interactive docs at `http://localhost:8000/docs`).

---

## What I learned / engineering highlights

- Designing a **two-stage retrieval** flow measurably improved answer quality over naive single-pass vector search.
- Running an LLM **locally** is very doable for real products — the trade-off is memory, which I addressed with quantization and on-demand loading.
- **Multilingual RAG is its own challenge**: keeping Arabic and English semantically aligned in the same vector space required careful embedding-model choice.
- **Evaluation matters.** Using RAGAS turned "it feels good" into measurable relevancy and precision numbers I could improve against.

---

## Contact

**Khaled Sharaf** — AI Engineer & Python Developer
📧 khaledsharaf622@gmail.com

Open to remote and freelance AI/ML engineering work.

---

*This README documents a personal project. Screenshots and a short demo video are the single highest-impact thing to add next — recruiters watch them.*
