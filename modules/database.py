import pandas as pd
import os
from sqlalchemy import create_engine, Column, Integer, String, Float, DateTime
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from datetime import datetime, timezone

Base = declarative_base()

# FIXED LINE BELOW
os.makedirs("data", exist_ok=True)
engine = create_engine('sqlite:///data/edupath.db', connect_args={"check_same_thread": False})

SessionLocal = sessionmaker(bind=engine)

class UserStats(Base):
    __tablename__ = "user_stats"
    id = Column(Integer, primary_key=True)
    timestamp = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    quiz_score = Column(Float)
    readiness_score = Column(Float)
    mood = Column(String)

Base.metadata.create_all(bind=engine)

def save_stats(quiz=None, readiness=None, mood=None):
    db = SessionLocal()
    db.add(UserStats(quiz_score=quiz, readiness_score=readiness, mood=mood))
    db.commit()
    db.close()

def get_history():
    return pd.read_sql("SELECT * FROM user_stats", engine)