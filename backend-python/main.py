from fastapi import FastAPI, File, UploadFile, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
import uvicorn
import os
import tempfile
from typing import List, Optional
from pydantic import BaseModel

from app.config import settings
from app.database import engine, get_db
from app import models
from app.analysis.protein_analysis import ProteinAnalyzer
from app.storage import minio_client
from app.api import proteins, analysis, trajectories, docking, mutation

models.Base.metadata.create_all(bind=engine)

app = FastAPI(title="Protein Structure Analysis Platform", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(proteins.router, prefix="/api/proteins", tags=["proteins"])
app.include_router(analysis.router, prefix="/api/analysis", tags=["analysis"])
app.include_router(trajectories.router, prefix="/api/trajectories", tags=["trajectories"])
app.include_router(docking.router, prefix="/api/docking", tags=["docking"])
app.include_router(mutation.router, prefix="/api/mutation", tags=["mutation"])

@app.get("/")
async def root():
    return {"message": "Protein Structure Analysis Platform API"}

@app.get("/health")
async def health_check():
    return {"status": "healthy"}

if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=True
    )
