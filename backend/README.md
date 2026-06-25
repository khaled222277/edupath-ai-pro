## EduPath AI Backend (FastAPI)

### Run

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn backend.main:app --reload --port 8000
```

### Notes

- The AI modules expect local folders under `data/` (SQLite DB, chroma db, uploads).
- The frontend will call this API at `http://localhost:8000`.

