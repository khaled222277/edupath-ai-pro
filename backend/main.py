from __future__ import annotations

import asyncio
import os
import shutil
import tempfile
from datetime import datetime, timezone
from typing import Any, Literal
import pandas as pd

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from modules.study_logic import StudyCoach
from modules.career_logic import CareerMentor
from modules.database import get_history, save_stats

try:
    from fpdf import FPDF
except Exception:
    FPDF = None

try:
    import arabic_reshaper
    from bidi.algorithm import get_display
except Exception:
    arabic_reshaper = None
    get_display = None

def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _is_arabic(text: str) -> bool:
    return bool(text) and any("\u0600" <= ch <= "\u06FF" for ch in text)


APP_DATA_DIR = os.path.abspath("data")
UPLOADS_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "test", "uploads")
TMP_DIR = os.path.join(UPLOADS_DIR, "tmp")
os.makedirs(APP_DATA_DIR, exist_ok=True)
os.makedirs(UPLOADS_DIR, exist_ok=True)
os.makedirs(TMP_DIR, exist_ok=True)

WEB_DIR = os.path.abspath("web")
WEB_ASSETS_DIR = os.path.join(WEB_DIR, "assets")
if os.path.isdir(WEB_ASSETS_DIR):
    app_static = StaticFiles(directory=WEB_ASSETS_DIR)

study = StudyCoach()
career = CareerMentor()

app = FastAPI(title="EduPath AI API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if os.path.isdir(WEB_ASSETS_DIR):
    app.mount("/assets", app_static, name="assets")


class StudyChatRequest(BaseModel):
    message: str = Field(..., min_length=1)
    language: Literal["auto", "en", "ar"] = "auto"


class StudyQuizRequest(BaseModel):
    count: int = Field(3, ge=3, le=10)
    language: Literal["auto", "en", "ar"] = "auto"


class CareerAnalyzeRequest(BaseModel):
    job_title: str = Field(..., min_length=2)


class CareerLearningPathRequest(BaseModel):
    missing_skills: list[str] = Field(default_factory=list)


class CareerInterviewQuestionRequest(BaseModel):
    job_title: str = Field(..., min_length=2)
    matched_skills: list[str] = Field(default_factory=list)
    missing_skills: list[str] = Field(default_factory=list)


class CareerInterviewEvaluateRequest(BaseModel):
    question: str = Field(..., min_length=1)
    answer: str = Field(..., min_length=1)


class SaveStatsRequest(BaseModel):
    quiz_score: float | None = None
    readiness_score: float | None = None
    mood: str | None = None


@app.get("/health")
def health() -> dict[str, Any]:
    return {"ok": True, "time": _utc_now().isoformat()}


@app.get("/")
def web_root() -> FileResponse:
    index_path = os.path.join(WEB_DIR, "index.html")
    if not os.path.isfile(index_path):
        raise HTTPException(status_code=404, detail="UI not built yet.")
    return FileResponse(index_path)


@app.get("/app/{rest_of_path:path}")
def web_app_fallback(rest_of_path: str) -> FileResponse:
    index_path = os.path.join(WEB_DIR, "index.html")
    if not os.path.isfile(index_path):
        raise HTTPException(status_code=404, detail="UI not built yet.")
    return FileResponse(index_path)


@app.post("/study/ingest")
async def study_ingest(files: list[UploadFile] = File(...)) -> dict[str, Any]:
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")

    tmp_dir = tempfile.mkdtemp(prefix="edupath_", dir=TMP_DIR)
    paths: list[str] = []
    try:
        for f in files:
            if not f.filename or not f.filename.lower().endswith(".pdf"):
                continue
            out_path = os.path.join(tmp_dir, os.path.basename(f.filename))
            with open(out_path, "wb") as out:
                out.write(await f.read())
            paths.append(out_path)

        if not paths:
            raise HTTPException(status_code=400, detail="Upload at least one PDF file.")

        msg = study.ingest_multiple_pdfs(paths)
        return {"message": msg}
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


@app.post("/study/chat")
def study_chat(req: StudyChatRequest) -> dict[str, Any]:
    force_language = None
    if req.language == "ar":
        force_language = "ar"
    elif req.language == "en":
        force_language = "en"
    answer = study.ask_tutor(req.message, force_language=force_language)
    rtl = (req.language == "ar") or _is_arabic(answer)
    return {"answer": answer, "rtl": rtl}


@app.post("/study/quiz")
def study_quiz(req: StudyQuizRequest) -> dict[str, Any]:
    in_arabic = req.language == "ar"
    if req.language == "auto":
        in_arabic = False
    if getattr(study, "vector_db", None) is None:
        raise HTTPException(status_code=400, detail="Please upload PDFs first.")
    quiz = study.generate_quiz(count=req.count, in_arabic=in_arabic)
    if quiz is None:
        raise HTTPException(status_code=500, detail="Quiz generation failed. Try again.")
    # Hard guarantee on count + options shape
    quiz = (quiz or [])[: req.count]
    return {"quiz": quiz, "rtl": in_arabic}


def _font_path_candidates() -> list[str]:
    win = os.environ.get("WINDIR", r"C:\Windows")
    return [
        os.path.join(win, "Fonts", "arial.ttf"),
        os.path.join(win, "Fonts", "segoeui.ttf"),
        os.path.join(win, "Fonts", "tahoma.ttf"),
    ]


def _pick_font() -> str | None:
    for p in _font_path_candidates():
        if os.path.isfile(p):
            return p
    return None


def _shape_text(s: str) -> str:
    s = str(s or "")
    if not _is_arabic(s):
        return s
    if arabic_reshaper and get_display:
        try:
            return get_display(arabic_reshaper.reshape(s))
        except Exception:
            return s
    return s


def _soft_wrap_long_runs(s: str, max_run: int = 16) -> str:
    # Prevent fpdf2 failures on very long tokens (no spaces).
    parts = []
    for token in str(s).split(" "):
        if len(token) <= max_run:
            parts.append(token)
            continue
        chunks = [token[i : i + max_run] for i in range(0, len(token), max_run)]
        parts.append(" ".join(chunks))
    return " ".join(parts)


def _pdf_base(title: str, use_unicode_font: bool):
    if FPDF is None:
        raise RuntimeError("PDF export dependency missing. Install/activate environment with fpdf2.")
    pdf = FPDF(unit="pt", format="A4")
    pdf.set_auto_page_break(auto=True, margin=48)
    pdf.add_page()
    if use_unicode_font:
        font_path = _pick_font()
        if font_path:
            pdf.add_font("ui", "", font_path)
            pdf.set_font("ui", size=12)
        else:
            pdf.set_font("Helvetica", size=12)
    else:
        pdf.set_font("Helvetica", size=12)
    pdf.set_text_color(20, 25, 35)
    pdf.set_fill_color(245, 247, 252)
    pdf.set_draw_color(220, 225, 235)
    pdf.set_line_width(0.5)
    pdf.set_font_size(16)
    pdf.cell(0, 22, _shape_text(title), ln=1)
    pdf.set_font_size(10)
    pdf.set_text_color(90, 100, 120)
    pdf.cell(0, 14, datetime.now().strftime("%Y-%m-%d %H:%M"), ln=1)
    pdf.ln(10)
    pdf.set_text_color(20, 25, 35)
    pdf.set_font_size(12)
    return pdf


def _pdf_to_bytes(pdf: Any) -> bytes:
    # fpdf2 output(dest="S") has edge-cases with unicode fonts on Windows.
    # Writing to a temp file is reliable.
    tmp_path = os.path.join(TMP_DIR, f"export_{os.getpid()}_{int(datetime.now().timestamp()*1000)}.pdf")
    pdf.output(tmp_path)
    with open(tmp_path, "rb") as f:
        data = f.read()
    try:
        os.remove(tmp_path)
    except Exception:
        pass
    return data


class ExportChatRequest(BaseModel):
    messages: list[dict[str, str]] = Field(default_factory=list)  # {role, text}


@app.post("/study/export/chat")
def export_chat_pdf(payload: ExportChatRequest) -> Response:
    if not payload.messages:
        raise HTTPException(status_code=400, detail="No chat messages.")
    use_unicode = any(_is_arabic((m.get("text") or "")) for m in payload.messages)
    pdf = _pdf_base("EduPath - Study Chat", use_unicode_font=use_unicode)
    for m in payload.messages:
        role = (m.get("role") or "").strip().lower()
        text = (m.get("text") or "").strip()
        if not text:
            continue
        label = "You" if role == "user" else "Tutor"
        pdf.set_font_size(11)
        pdf.set_text_color(90, 100, 120)
        pdf.set_x(pdf.l_margin)
        pdf.cell(0, 14, _shape_text(label), ln=1)
        pdf.set_text_color(20, 25, 35)
        pdf.set_font_size(12)
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(0, 16, _soft_wrap_long_runs(_shape_text(text)))
        pdf.ln(10)
    out = _pdf_to_bytes(pdf)
    return Response(
        content=out,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="edupath-chat.pdf"'},
    )


class ExportQuizRequest(BaseModel):
    quiz: list[dict[str, Any]] = Field(default_factory=list)
    chosenByIndex: list[str] = Field(default_factory=list)
    scorePct: int | None = None


@app.post("/study/export/quiz")
def export_quiz_pdf(payload: ExportQuizRequest) -> Response:
    if not payload.quiz:
        raise HTTPException(status_code=400, detail="No quiz items.")
    def has_arabic_quiz() -> bool:
        for q in payload.quiz:
            if _is_arabic(q.get("question") or ""):
                return True
            if _is_arabic(q.get("answer") or ""):
                return True
            for o in (q.get("options") or []):
                if _is_arabic(o):
                    return True
        return False

    pdf = _pdf_base("EduPath - Quiz", use_unicode_font=has_arabic_quiz())
    show_answers = payload.scorePct is not None and payload.scorePct < 100
    if payload.scorePct is not None:
        pdf.set_text_color(90, 100, 120)
        pdf.set_font_size(11)
        pdf.set_x(pdf.l_margin)
        pdf.cell(0, 14, _shape_text(f"Score: {payload.scorePct}%"), ln=1)
        pdf.ln(10)
        pdf.set_text_color(20, 25, 35)

    for i, q in enumerate(payload.quiz):
        question = str(q.get("question") or "").strip()
        options = q.get("options") or []
        options = [str(o) for o in options]
        answer = str(q.get("answer") or "").strip()
        chosen = str(payload.chosenByIndex[i] if i < len(payload.chosenByIndex) else "").strip()

        pdf.set_text_color(20, 25, 35)
        pdf.set_font_size(12)
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(0, 16, _soft_wrap_long_runs(_shape_text(f"{i+1}. {question}")))
        pdf.ln(4)
        pdf.set_font_size(11)
        for idx, opt in enumerate(options):
            prefix = chr(ord("A") + idx) + ") "
            line = prefix + str(opt)
            suffix = ""
            if chosen and str(opt).strip() == chosen:
                suffix = " (your choice)"
            if show_answers and str(opt).strip() == answer:
                suffix = " (correct)"
            pdf.set_x(pdf.l_margin)
            pdf.multi_cell(0, 15, _soft_wrap_long_runs(_shape_text(line + suffix)))
        if show_answers:
            pdf.ln(3)
            pdf.set_text_color(90, 100, 120)
            pdf.set_x(pdf.l_margin)
            pdf.multi_cell(0, 15, _soft_wrap_long_runs(_shape_text(f"Correct answer: {answer}")))
            pdf.set_text_color(20, 25, 35)
        pdf.ln(12)

    out = _pdf_to_bytes(pdf)
    return Response(
        content=out,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="edupath-quiz.pdf"'},
    )


@app.get("/study/images")
def study_images() -> dict[str, Any]:
    img_dir = getattr(study, "img_dir", None)
    if not img_dir or not os.path.isdir(img_dir):
        return {"images": []}
    items = []
    for name in sorted(os.listdir(img_dir)):
        if name.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
            items.append({"id": name, "url": f"/study/images/{name}"})
    return {"images": items}


@app.get("/study/images/{image_id}")
def study_image_file(image_id: str) -> FileResponse:
    img_dir = getattr(study, "img_dir", None)
    if not img_dir:
        raise HTTPException(status_code=404, detail="No images directory.")
    path = os.path.abspath(os.path.join(img_dir, image_id))
    if not path.startswith(os.path.abspath(img_dir)) or not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="Image not found.")
    return FileResponse(path)


@app.post("/study/images/{image_id}/describe")
def study_describe_image(image_id: str) -> dict[str, Any]:
    img_dir = getattr(study, "img_dir", None)
    if not img_dir:
        raise HTTPException(status_code=404, detail="No images directory.")
    path = os.path.abspath(os.path.join(img_dir, image_id))
    if not path.startswith(os.path.abspath(img_dir)) or not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="Image not found.")
    text = study.describe_chart(path)
    return {"description": text, "rtl": _is_arabic(text)}


@app.post("/career/analyze")
async def career_analyze(job_title: str = Form(...), cv: UploadFile = File(...)) -> dict[str, Any]:
    if not cv.filename or not cv.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="CV must be a PDF.")

    tmp_dir = tempfile.mkdtemp(prefix="edupath_cv_", dir=TMP_DIR)
    try:
        cv_path = os.path.join(tmp_dir, os.path.basename(cv.filename))
        with open(cv_path, "wb") as out:
            out.write(await cv.read())

        print("career_analyze: saved cv", cv_path)
        cv_text = await asyncio.to_thread(career.extract_cv_text, cv_path)
        print("career_analyze: extracted cv text length", len(cv_text))
        data = await asyncio.to_thread(career.analyze_gap, cv_text, job_title)
        print("career_analyze: analysis returned")
        readiness = float(data.get("readiness_score", 0))
        await asyncio.to_thread(save_stats, readiness=readiness)
        print("career_analyze: stats saved")
        return data
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


@app.post("/career/learning-path")
def career_learning_path(payload: CareerLearningPathRequest) -> dict[str, Any]:
    recs, roadmap = career.get_learning_path(payload.missing_skills)
    return {"recommendations": recs, "roadmap": roadmap}


@app.post("/career/interview/question")
def career_interview_question(payload: CareerInterviewQuestionRequest) -> dict[str, Any]:
    q = career.conduct_mock_interview(
        job_title=payload.job_title,
        matched_skills=payload.matched_skills,
        missing_skills=payload.missing_skills,
    )
    return {"question": q, "rtl": _is_arabic(q)}


@app.post("/career/interview/evaluate")
def career_interview_evaluate(payload: CareerInterviewEvaluateRequest) -> dict[str, Any]:
    result = career.evaluate_interview(question=payload.question, answer=payload.answer)
    return result


@app.post("/stats/save")
def stats_save(payload: SaveStatsRequest) -> dict[str, Any]:
    save_stats(quiz=payload.quiz_score, readiness=payload.readiness_score, mood=payload.mood)
    return {"ok": True}


@app.get("/stats/history")
def stats_history(start: str | None = None, end: str | None = None) -> dict[str, Any]:
    df = get_history()
    if df is None or df.empty:
        return {"rows": []}

    def parse_dt(s: str) -> datetime:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))

    # Convert timestamp column to datetime and normalize to UTC
    if not pd.api.types.is_datetime64_any_dtype(df["timestamp"]):
        df["timestamp"] = pd.to_datetime(df["timestamp"])
    
    # Ensure timestamp column is timezone-aware and in UTC
    if df["timestamp"].dt.tz is None:
        df["timestamp"] = df["timestamp"].dt.tz_localize('UTC')
    else:
        df["timestamp"] = df["timestamp"].dt.tz_convert('UTC')

    if start:
        sdt = parse_dt(start)
        # Ensure filter datetime is timezone-aware and in UTC
        if sdt.tzinfo is None:
            sdt = sdt.replace(tzinfo=timezone.utc)
        else:
            sdt = sdt.astimezone(timezone.utc)
        df = df[df["timestamp"] >= sdt]
    if end:
        edt = parse_dt(end)
        # Ensure filter datetime is timezone-aware and in UTC
        if edt.tzinfo is None:
            edt = edt.replace(tzinfo=timezone.utc)
        else:
            edt = edt.astimezone(timezone.utc)
        df = df[df["timestamp"] <= edt]

    rows = []
    for _, r in df.sort_values("timestamp").iterrows():
        ts = r["timestamp"]
        if isinstance(ts, datetime):
            ts_iso = ts.replace(tzinfo=timezone.utc).isoformat()
        else:
            ts_iso = str(ts)
        rows.append(
            {
                "id": int(r["id"]),
                "timestamp": ts_iso,
                "quiz_score": None if r.get("quiz_score") != r.get("quiz_score") else float(r.get("quiz_score")),
                "readiness_score": None
                if r.get("readiness_score") != r.get("readiness_score")
                else float(r.get("readiness_score")),
                "mood": None if not r.get("mood") or r.get("mood") != r.get("mood") else str(r.get("mood")),
            }
        )
    return {"rows": rows}

