from pydantic_settings import BaseSettings
from typing import Optional


class Settings(BaseSettings):
    APP_NAME: str = "Protein Analysis Platform"
    
    DATABASE_URL: str = "postgresql://postgres:postgres@localhost:5432/protein_db"
    
    MINIO_ENDPOINT: str = "localhost:9000"
    MINIO_ACCESS_KEY: str = "minioadmin"
    MINIO_SECRET_KEY: str = "minioadmin"
    MINIO_BUCKET: str = "protein-trajectories"
    MINIO_SECURE: bool = False
    
    TEMP_DIR: str = "/tmp/protein_analysis"
    
    CPP_SERVICE_URL: str = "http://localhost:8080"

    class Config:
        env_file = ".env"


settings = Settings()
