from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
import tempfile
import os

from ..database import get_db
from .. import models
from ..storage import minio_client
from ..analysis.protein_analysis import ProteinAnalyzer

router = APIRouter()


class ProteinCreate(BaseModel):
    name: str
    pdb_id: Optional[str] = None
    description: Optional[str] = None
    sequence: Optional[str] = None


class ProteinResponse(BaseModel):
    id: int
    name: str
    pdb_id: Optional[str]
    description: Optional[str]
    sequence: Optional[str]
    num_residues: Optional[int]

    class Config:
        from_attributes = True


@router.get("/", response_model=List[ProteinResponse])
def list_proteins(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    proteins = db.query(models.Protein).offset(skip).limit(limit).all()
    return proteins


@router.get("/{protein_id}", response_model=ProteinResponse)
def get_protein(protein_id: int, db: Session = Depends(get_db)):
    protein = db.query(models.Protein).filter(models.Protein.id == protein_id).first()
    if protein is None:
        raise HTTPException(status_code=404, detail="Protein not found")
    return protein


@router.post("/", response_model=ProteinResponse)
async def upload_protein(
    name: str,
    pdb_id: Optional[str] = None,
    description: Optional[str] = None,
    pdb_file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as tmp:
        tmp.write(await pdb_file.read())
        tmp_path = tmp.name
    
    try:
        analyzer = ProteinAnalyzer(tmp_path)
        num_residues = analyzer.get_num_residues()
        sequence = ''.join([res.resname for res in analyzer.universe.residues])
    except Exception as e:
        os.unlink(tmp_path)
        raise HTTPException(status_code=400, detail=f"Invalid PDB file: {str(e)}")
    
    object_name = f"proteins/{name}_{os.urandom(4).hex()}.pdb"
    minio_client.upload_file(tmp_path, object_name)
    os.unlink(tmp_path)
    
    db_protein = models.Protein(
        name=name,
        pdb_id=pdb_id,
        description=description,
        sequence=sequence,
        num_residues=num_residues
    )
    db.add(db_protein)
    db.commit()
    db.refresh(db_protein)
    
    return db_protein


@router.get("/{protein_id}/pdb")
def get_protein_pdb(protein_id: int, db: Session = Depends(get_db)):
    protein = db.query(models.Protein).filter(models.Protein.id == protein_id).first()
    if protein is None:
        raise HTTPException(status_code=404, detail="Protein not found")
    
    object_name = f"proteins/{protein.name}_*.pdb"
    files = minio_client.list_files(f"proteins/{protein.name}")
    
    if not files:
        raise HTTPException(status_code=404, detail="PDB file not found")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as tmp:
        minio_client.download_file(files[0], tmp.name)
        with open(tmp.name, 'r') as f:
            content = f.read()
        os.unlink(tmp.name)
    
    return {"pdb_content": content, "filename": os.path.basename(files[0])}


@router.delete("/{protein_id}")
def delete_protein(protein_id: int, db: Session = Depends(get_db)):
    protein = db.query(models.Protein).filter(models.Protein.id == protein_id).first()
    if protein is None:
        raise HTTPException(status_code=404, detail="Protein not found")
    
    files = minio_client.list_files(f"proteins/{protein.name}")
    for f in files:
        minio_client.delete_file(f)
    
    db.delete(protein)
    db.commit()
    
    return {"message": "Protein deleted successfully"}
