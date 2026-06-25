import pandas as pd
import json, os, ollama, re
from langchain_community.document_loaders import PyPDFLoader
from langchain_ollama import ChatOllama
import random
from urllib.parse import quote_plus
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError

class CareerMentor:
    def __init__(self):
        self.llm = None
        try:
            self.llm = ChatOllama(model="llama3", temperature=0.1)
        except Exception as e:
            print(f"Career LLM initialization failed: {e}")

        try:
            self.skills_df = pd.read_excel('data/raw/Skills.xlsx')
            self.courses_df = pd.read_csv('data/raw/udemy_courses.csv')
            print("Career Datasets Loaded Successfully")
        except Exception as e:
            self.skills_df = None
            self.courses_df = None
            print(f"Dataset loading error: {e}")

    def extract_cv_text(self, path):
        try:
            loader = PyPDFLoader(path)
            return " ".join([p.page_content for p in loader.load()])
        except:
            return ""

    def fetch_live_market_data(self, job_title):
        def fallback_jobs(title: str):
            q = quote_plus(title)
            return [
                {
                    "title": f"{title} (search)",
                    "company": "LinkedIn",
                    "url": f"https://www.linkedin.com/jobs/search/?keywords={q}",
                },
                {
                    "title": f"{title} (search)",
                    "company": "Indeed",
                    "url": f"https://www.indeed.com/jobs?q={q}&l=Remote",
                },
                {
                    "title": f"{title} (search)",
                    "company": "Google Jobs",
                    "url": f"https://www.google.com/search?q={q}+remote+jobs",
                },
            ]

        try:
            try:
                from jobspy import scrape_jobs  # optional dependency at runtime
            except Exception:
                return "Standard 2025 Industry Requirements", fallback_jobs(job_title)

            # Scraping can occasionally hang. Keep API responsive with a hard timeout.
            with ThreadPoolExecutor(max_workers=1) as pool:
                future = pool.submit(
                    scrape_jobs,
                    site_name=["linkedin", "indeed"],
                    search_term=job_title,
                    location="Remote",
                    results_wanted=3,
                    hours_old=72,
                    enforce_desktop=True,
                )
                try:
                    jobs = future.result(timeout=18)
                except FuturesTimeoutError:
                    return "Standard 2025 Industry Requirements", fallback_jobs(job_title)
            
            job_list = []
            market_text = ""
            if not jobs.empty:
                jobs = jobs.sort_values(by='date_posted', ascending=False)
                for _, row in jobs.head(3).iterrows():
                    job_list.append({"title": row['title'], "company": row['company'], "url": row['job_url']})
                    market_text += f"Job: {row['title']} at {row['company']}. Desc: {row['description'][:500]}\n"
                return market_text, job_list
            return "Standard 2025 Industry Requirements", fallback_jobs(job_title)
        except:
            return "Standard 2025 Industry Requirements", fallback_jobs(job_title)

    def analyze_gap(self, cv_text, job_title):
        print("analyze_gap: start", job_title, "cv_text_len", len(cv_text))
        market_text, live_jobs = self.fetch_live_market_data(job_title)

        if self.llm is None:
            print("analyze_gap: no llm available, returning fallback")
            return {
                "matched": [],
                "missing": ["Cloud Computing"],
                "readiness_score": 50,
                "tip": "Career assistant unavailable; showing fallback insights.",
                "live_jobs": live_jobs,
            }
        
        prompt = f"""
        CV DATA: {cv_text[:2000]}
        MARKET DATA: {market_text[:2000]}
        TASK: Compare CV to {job_title} market.
        Return ONLY a JSON object:
        {{
          "matched": ["skill1", "skill2"],
          "missing": ["skill3", "skill4"],
          "readiness_score": (0-100),
          "tip": "Short career advice"
        }}
        """
        
        try:
            with ThreadPoolExecutor(max_workers=1) as pool:
                future = pool.submit(self.llm.invoke, prompt)
                res = future.result(timeout=20).content

            start, end = res.find("{"), res.rfind("}") + 1
            data = json.loads(res[start:end])

            def flatten_list(items):
                clean_list = []
                for item in items:
                    if isinstance(item, dict):
                        clean_list.append(str(list(item.values())[0]))
                    else:
                        clean_list.append(str(item))
                return clean_list

            data['matched'] = flatten_list(data.get('matched', []))
            data['missing'] = flatten_list(data.get('missing', []))
            data['live_jobs'] = live_jobs

            return data
        except Exception as e:
            print(f"Career analyze failed or timed out: {e}")
            return {"matched":[], "missing": ["Cloud Computing"], "readiness_score": 50, "live_jobs": live_jobs}

    def get_learning_path(self, missing_skills):
        def fallback_recommendations(skills):
            skills = [str(s).strip() for s in (skills or []) if str(s).strip()]
            seed = skills[:3] if skills else ["General interview skills"]
            out = []
            for s in seed:
                q = quote_plus(s)
                out.extend(
                    [
                        {"skill": s, "title": f"{s} - Coursera (search)", "url": f"https://www.coursera.org/search?query={q}"},
                        {"skill": s, "title": f"{s} - Udemy (search)", "url": f"https://www.udemy.com/courses/search/?q={q}"},
                        {"skill": s, "title": f"{s} - YouTube (search)", "url": f"https://www.youtube.com/results?search_query={q}"},
                    ]
                )
            return out[:3]

        def fallback_roadmap(skills):
            skills = [str(s).strip() for s in (skills or []) if str(s).strip()]
            focus = ", ".join(skills[:6]) if skills else "core skills for your target role"
            return (
                "Week 1: Refresh fundamentals and vocabulary for: "
                + focus
                + "\nWeek 2: Practice hands-on mini projects (1 per skill cluster) and take notes.\n"
                  "Week 3: Solve 20–30 targeted exercises + build a small portfolio artifact.\n"
                  "Week 4: Mock interviews + review weak areas + finalize a short summary sheet."
            )

        recommendations = []
        if self.courses_df is not None:
            for skill in missing_skills:
                clean_skill = re.sub(r'\(.*?\)', '', str(skill)).strip()
                search_term = " ".join(clean_skill.split()[:2])

                match = self.courses_df[self.courses_df['course_title'].str.contains(search_term, case=False, na=False)]
                if not match.empty:
                    row = match.iloc[0]
                    recommendations.append({"skill": skill, "title": row['course_title'], "url": row['url']})
                if len(recommendations) >= 3:
                    break

        if not recommendations:
            recommendations = fallback_recommendations(missing_skills)

        if self.llm is None:
            roadmap = fallback_roadmap(missing_skills)
            return recommendations, roadmap

        try:
            roadmap = self.llm.invoke(
                f"Create a 4-week study plan for these skills: {missing_skills}. One goal per week."
            ).content
            if not roadmap or len(str(roadmap).strip()) < 20:
                roadmap = fallback_roadmap(missing_skills)
        except Exception:
            roadmap = fallback_roadmap(missing_skills)

        return recommendations, roadmap

    def conduct_mock_interview(self, job_title, matched_skills, missing_skills):
        matched_skills = [str(s) for s in (matched_skills or [])]
        missing_skills = [str(s) for s in (missing_skills or [])]
        job_words = job_title.lower().split()
        job_related_matched = [s for s in matched_skills if any(word in s.lower() for word in job_words)]
     
        if missing_skills and random.random() > 0.4: # 60% chance to test a gap
            skill = random.choice(missing_skills)
            context = f"This is a skill MISSING for a {job_title} role. Test their potential."
        elif job_related_matched:
            skill = random.choice(job_related_matched)
            context = f"This is a CORE skill for {job_title} found in the CV. Verify they are a SENIOR expert."
        elif matched_skills:
            skill = random.choice(matched_skills)
            context = f"This is a secondary skill from the CV. Test how it applies to a {job_title} role."
        else:
            skill = job_title
            context = "General technical interview."

        if self.llm is None:
            return f"What is your experience with {skill} and how would you apply it to a {job_title} role?"

        prompt = f"""
        ROLE: Senior Technical Interviewer for a {job_title} position.
        TARGET SKILL: {skill}
        CONTEXT: {context}

        TASK: Ask ONE challenging technical question. 
        If the skill is secondary (like SQL for a Networking role), ask how they would use it in that specific job.
        Do not provide the answer.
        """
        return self.llm.invoke(prompt).content

    def evaluate_interview(self, question, answer):
        if self.llm is None:
            return {"score": 75, "feedback": "Interview evaluator is currently unavailable. Please rely on the fallback question and review your response manually."}

        prompt = f"""
        YOU ARE A SENIOR TECHNICAL INTERVIEWER.
        QUESTION: {question}
        CANDIDATE ANSWER: {answer}

        TASK: 
        1. Grade technical accuracy (0-100).
        2. Provide short, professional feedback.

        OUTPUT FORMAT: You MUST return ONLY a JSON object. No other text.
        Format Example: {{"score": 90, "feedback": "Great explanation."}}
        """
        
        try:
            response = self.llm.invoke(prompt).content.strip()

            clean_res = re.sub(r'```(?:json)?', '', response).strip()
            clean_res = clean_res.replace('```', '').strip()

            start = clean_res.find("{")
            end = clean_res.rfind("}") + 1
            
            if start != -1 and end != 0:
                json_str = clean_res[start:end]
                result = json.loads(json_str)
                return {
                    "score": int(result.get("score", 50)),
                    "feedback": str(result.get("feedback", "No feedback provided."))
                }
                
            score_match = re.search(r'"score":\s*(\d+)', response)
            if score_match:
                return {"score": int(score_match.group(1)), "feedback": "Feedback extraction failed, but score was recovered."}

            return {"score": 0, "feedback": "AI output format error. Please try clicking 'Submit' again."}

        except Exception as e:
            print(f"DEBUG: Evaluation failed with error: {e}")
            return {"score": 0, "feedback": f"System encountered a parsing error. Error: {str(e)}"}