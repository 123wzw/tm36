from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
import tempfile
import os
import json
import numpy as np

from ..database import get_db
from .. import models
from ..storage import minio_client
from ..analysis.mutation import MutationAnalyzer

router = APIRouter()


class MutationRequest(BaseModel):
    protein_id: int
    residue_number: int
    original_amino_acid: str
    mutated_amino_acid: str
    chain: Optional[str] = "A"


class MutationResponse(BaseModel):
    mutation_analysis_id: int
    status: str
    ddg: Optional[float]
    stability_change: Optional[str]
    wt_coordinates: List[List[float]]
    mut_coordinates: List[List[float]]
    residue_changes: List[dict]


@router.get("/amino-acids")
def get_amino_acid_options():
    from ..analysis.mutation import MutationAnalyzer
    return MutationAnalyzer.get_amino_acid_options()


@router.post("/run", response_model=MutationResponse)
def run_mutation_analysis(
    request: MutationRequest,
    db: Session = Depends(get_db)
):
    protein = db.query(models.Protein).filter(
        models.Protein.id == request.protein_id
    ).first()
    if protein is None:
        raise HTTPException(status_code=404, detail="Protein not found")
    
    files = minio_client.list_files(f"proteins/{protein.name}")
    if not files:
        raise HTTPException(status_code=404, detail="PDB file not found")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as tmp:
        minio_client.download_file(files[0], tmp.name)
        pdb_path = tmp.name
    
    mutation_analysis = models.MutationAnalysis(
        protein_id=request.protein_id,
        residue_number=request.residue_number,
        original_amino_acid=request.original_amino_acid,
        mutated_amino_acid=request.mutated_amino_acid,
        chain=request.chain,
        status="running"
    )
    db.add(mutation_analysis)
    db.commit()
    db.refresh(mutation_analysis)
    
    try:
        analyzer = MutationAnalyzer()
        result = analyzer.mutate_residue(
            pdb_path=pdb_path,
            residue_number=request.residue_number,
            new_residue=request.mutated_amino_acid,
            chain=request.chain
        )
        
        residue_change = models.MutationResidueChange(
            mutation_analysis_id=mutation_analysis.id,
            residue_number=request.residue_number,
            original_aa=request.original_amino_acid,
            mutated_aa=request.mutated_amino_acid,
            chain=request.chain,
            rmsd=result['rmsd'],
            displacement=result['displacement']
        )
        db.add(residue_change)
        
        mutation_analysis.status = "completed"
        mutation_analysis.ddg = result['ddg']
        mutation_analysis.stability_change = result['stability_change']
        db.commit()
        
    except Exception as e:
        os.unlink(pdb_path)
        mutation_analysis.status = "failed"
        mutation_analysis.error_message = str(e)
        db.commit()
        raise HTTPException(status_code=500, detail=f"Mutation analysis failed: {str(e)}")
    
    os.unlink(pdb_path)
    
    return {
        'mutation_analysis_id': mutation_analysis.id,
        'status': 'completed',
        'ddg': result['ddg'],
        'stability_change': result['stability_change'],
        'wt_coordinates': result['wt_coordinates'],
        'mut_coordinates': result['mut_coordinates'],
        'residue_changes': [
            {
                'residue_number': request.residue_number,
                'original_aa': request.original_amino_acid,
                'mutated_aa': request.mutated_amino_acid,
                'rmsd': result['rmsd'],
                'displacement': result['displacement']
            }
        ]
    }


@router.get("/{mutation_analysis_id}")
def get_mutation_result(mutation_analysis_id: int, db: Session = Depends(get_db)):
    mutation_analysis = db.query(models.MutationAnalysis).filter(
        models.MutationAnalysis.id == mutation_analysis_id
    ).first()
    if mutation_analysis is None:
        raise HTTPException(status_code=404, detail="Mutation analysis not found")
    
    residue_changes = db.query(models.MutationResidueChange).filter(
        models.MutationResidueChange.mutation_analysis_id == mutation_analysis_id
    ).all()
    
    return {
        'mutation_analysis': {
            'id': mutation_analysis.id,
            'protein_id': mutation_analysis.protein_id,
            'residue_number': mutation_analysis.residue_number,
            'original_amino_acid': mutation_analysis.original_amino_acid,
            'mutated_amino_acid': mutation_analysis.mutated_amino_acid,
            'chain': mutation_analysis.chain,
            'status': mutation_analysis.status,
            'ddg': mutation_analysis.ddg,
            'stability_change': mutation_analysis.stability_change,
            'created_at': mutation_analysis.created_at
        },
        'residue_changes': [
            {
                'residue_number': change.residue_number,
                'original_aa': change.original_aa,
                'mutated_aa': change.mutated_aa,
                'chain': change.chain,
                'rmsd': change.rmsd,
                'displacement': change.displacement
            }
            for change in residue_changes
        ]
    }


@router.get("/protein/{protein_id}/analyses")
def list_mutation_analyses(protein_id: int, db: Session = Depends(get_db)):
    analyses = db.query(models.MutationAnalysis).filter(
        models.MutationAnalysis.protein_id == protein_id
    ).order_by(models.MutationAnalysis.created_at.desc()).all()
    
    return [
        {
            'id': analysis.id,
            'residue_number': analysis.residue_number,
            'mutation': f"{analysis.original_amino_acid}{analysis.residue_number}{analysis.mutated_amino_acid}",
            'status': analysis.status,
            'ddg': analysis.ddg,
            'stability_change': analysis.stability_change,
            'created_at': analysis.created_at
        }
        for analysis in analyses
    ]


@router.post("/compare")
def compare_structures(
    mutation_analysis_id: int,
    db: Session = Depends(get_db)
):
    mutation_analysis = db.query(models.MutationAnalysis).filter(
        models.MutationAnalysis.id == mutation_analysis_id
    ).first()
    if mutation_analysis is None:
        raise HTTPException(status_code=404, detail="Mutation analysis not found")
    
    protein = db.query(models.Protein).filter(
        models.Protein.id == mutation_analysis.protein_id
    ).first()
    if protein is None:
        raise HTTPException(status_code=404, detail="Protein not found")
    
    files = minio_client.list_files(f"proteins/{protein.name}")
    if not files:
        raise HTTPException(status_code=404, detail="PDB file not found")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as tmp:
        minio_client.download_file(files[0], tmp.name)
        pdb_path = tmp.name
    
    try:
        analyzer = MutationAnalyzer()
        result = analyzer.mutate_residue(
            pdb_path=pdb_path,
            residue_number=mutation_analysis.residue_number,
            new_residue=mutation_analysis.mutated_amino_acid,
            chain=mutation_analysis.chain or "A"
        )
        
        comparison = analyzer.compare_structures(
            np.array(result['wt_coordinates']),
            np.array(result['mut_coordinates'])
        )
        
    except Exception as e:
        os.unlink(pdb_path)
        raise HTTPException(status_code=500, detail=f"Structure comparison failed: {str(e)}")
    
    os.unlink(pdb_path)
    
    return {
        'wt_coordinates': result['wt_coordinates'],
        'mut_coordinates': result['mut_coordinates'],
        'rmsd_per_residue': comparison['rmsd_per_residue'].tolist(),
        'overall_rmsd': comparison['overall_rmsd'],
        'significant_changes': [
            {
                'residue_index': int(idx),
                'rmsd': float(rmsd)
            }
            for idx, rmsd in comparison['significant_changes']
        ]
    }


@router.delete("/{mutation_analysis_id}")
def delete_mutation_analysis(mutation_analysis_id: int, db: Session = Depends(get_db)):
    mutation_analysis = db.query(models.MutationAnalysis).filter(
        models.MutationAnalysis.id == mutation_analysis_id
    ).first()
    if mutation_analysis is None:
        raise HTTPException(status_code=404, detail="Mutation analysis not found")
    
    db.query(models.MutationResidueChange).filter(
        models.MutationResidueChange.mutation_analysis_id == mutation_analysis_id
    ).delete()
    
    db.delete(mutation_analysis)
    db.commit()
    
    return {"message": "Mutation analysis deleted successfully"}
