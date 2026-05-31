from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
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
from ..analysis.docking import DockingCalculator, BindingAffinityHeatmap

router = APIRouter()


class DockingRequest(BaseModel):
    protein_id: int
    ligand_smiles: Optional[str] = None
    center_x: float
    center_y: float
    center_z: float
    size_x: float = 20.0
    size_y: float = 20.0
    size_z: float = 20.0
    exhaustiveness: int = 8
    num_modes: int = 9


class DockingResponse(BaseModel):
    docking_run_id: int
    status: str
    num_poses: int
    best_affinity: Optional[float]
    poses: List[dict]


class HeatmapRequest(BaseModel):
    docking_run_id: int
    resolution: int = 50
    bandwidth: float = 2.0


@router.post("/run", response_model=DockingResponse)
def run_docking(
    request: DockingRequest,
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
        receptor_path = tmp.name
    
    docking_run = models.DockingRun(
        protein_id=request.protein_id,
        ligand_smiles=request.ligand_smiles,
        center_x=request.center_x,
        center_y=request.center_y,
        center_z=request.center_z,
        size_x=request.size_x,
        size_y=request.size_y,
        size_z=request.size_z,
        exhaustiveness=request.exhaustiveness,
        num_modes=request.num_modes,
        status="running"
    )
    db.add(docking_run)
    db.commit()
    db.refresh(docking_run)
    
    try:
        calculator = DockingCalculator()
        results = calculator.run_docking(
            receptor_pdb_path=receptor_path,
            ligand_smiles=request.ligand_smiles,
            center=(request.center_x, request.center_y, request.center_z),
            box_size=(request.size_x, request.size_y, request.size_z),
            exhaustiveness=request.exhaustiveness,
            num_modes=request.num_modes
        )
        
        poses = []
        best_affinity = None
        for i, pose in enumerate(results['poses']):
            if best_affinity is None or pose['affinity'] < best_affinity:
                best_affinity = pose['affinity']
            
            db_pose = models.DockingPose(
                docking_run_id=docking_run.id,
                pose_index=i,
                affinity=pose['affinity'],
                coordinates=json.dumps(pose['coordinates']),
                pose_data=json.dumps(pose)
            )
            db.add(db_pose)
            poses.append({
                'pose_index': i,
                'affinity': pose['affinity'],
                'coordinates': pose['coordinates']
            })
        
        docking_run.status = "completed"
        docking_run.best_affinity = best_affinity
        db.commit()
        
    except Exception as e:
        os.unlink(receptor_path)
        docking_run.status = "failed"
        docking_run.error_message = str(e)
        db.commit()
        raise HTTPException(status_code=500, detail=f"Docking failed: {str(e)}")
    
    os.unlink(receptor_path)
    
    return {
        'docking_run_id': docking_run.id,
        'status': 'completed',
        'num_poses': len(poses),
        'best_affinity': best_affinity,
        'poses': poses
    }


@router.get("/{docking_run_id}")
def get_docking_result(docking_run_id: int, db: Session = Depends(get_db)):
    docking_run = db.query(models.DockingRun).filter(
        models.DockingRun.id == docking_run_id
    ).first()
    if docking_run is None:
        raise HTTPException(status_code=404, detail="Docking run not found")
    
    poses = db.query(models.DockingPose).filter(
        models.DockingPose.docking_run_id == docking_run_id
    ).order_by(models.DockingPose.affinity).all()
    
    return {
        'docking_run': {
            'id': docking_run.id,
            'protein_id': docking_run.protein_id,
            'status': docking_run.status,
            'best_affinity': docking_run.best_affinity,
            'center': (docking_run.center_x, docking_run.center_y, docking_run.center_z),
            'box_size': (docking_run.size_x, docking_run.size_y, docking_run.size_z)
        },
        'poses': [
            {
                'pose_index': pose.pose_index,
                'affinity': pose.affinity,
                'coordinates': json.loads(pose.coordinates)
            }
            for pose in poses
        ]
    }


@router.get("/protein/{protein_id}/runs")
def list_docking_runs(protein_id: int, db: Session = Depends(get_db)):
    runs = db.query(models.DockingRun).filter(
        models.DockingRun.protein_id == protein_id
    ).order_by(models.DockingRun.created_at.desc()).all()
    
    return [
        {
            'id': run.id,
            'status': run.status,
            'best_affinity': run.best_affinity,
            'created_at': run.created_at
        }
        for run in runs
    ]


@router.post("/heatmap")
def generate_heatmap(
    request: HeatmapRequest,
    db: Session = Depends(get_db)
):
    docking_run = db.query(models.DockingRun).filter(
        models.DockingRun.id == request.docking_run_id
    ).first()
    if docking_run is None:
        raise HTTPException(status_code=404, detail="Docking run not found")
    
    poses = db.query(models.DockingPose).filter(
        models.DockingPose.docking_run_id == request.docking_run_id
    ).all()
    
    pose_coordinates = []
    for pose in poses:
        coords = json.loads(pose.coordinates)
        pose_coordinates.append(np.array(coords))
    
    heatmap = BindingAffinityHeatmap(
        center=(docking_run.center_x, docking_run.center_y, docking_run.center_z),
        box_size=(docking_run.size_x, docking_run.size_y, docking_run.size_z)
    )
    
    result = heatmap.generate_heatmap_volume(
        pose_coordinates,
        resolution=request.resolution,
        bandwidth=request.bandwidth
    )
    
    return {
        'grid_dimensions': result['grid_dimensions'],
        'origin': result['origin'],
        'spacing': result['spacing'],
        'values': result['heatmap_values'].flatten().tolist(),
        'min_value': float(result['heatmap_values'].min()),
        'max_value': float(result['heatmap_values'].max())
    }


@router.delete("/{docking_run_id}")
def delete_docking_run(docking_run_id: int, db: Session = Depends(get_db)):
    docking_run = db.query(models.DockingRun).filter(
        models.DockingRun.id == docking_run_id
    ).first()
    if docking_run is None:
        raise HTTPException(status_code=404, detail="Docking run not found")
    
    db.query(models.DockingPose).filter(
        models.DockingPose.docking_run_id == docking_run_id
    ).delete()
    
    db.delete(docking_run)
    db.commit()
    
    return {"message": "Docking run deleted successfully"}
