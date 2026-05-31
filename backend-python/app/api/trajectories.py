from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
import tempfile
import os
import json
import hashlib
from functools import lru_cache
from pathlib import Path

from ..database import get_db
from .. import models
from ..storage import minio_client
from ..analysis.protein_analysis import ProteinAnalyzer
from ..config import settings

router = APIRouter()

CACHE_DIR = os.path.join(settings.TEMP_DIR, "trajectory_cache")
os.makedirs(CACHE_DIR, exist_ok=True)


class TrajectoryCache:
    _analyzers = {}
    _file_paths = {}
    
    @classmethod
    def get_analyzer(cls, trajectory_id: int, topology_file: str, trajectory_file: str) -> ProteinAnalyzer:
        if trajectory_id not in cls._analyzers:
            cache_key = hashlib.md5(f"{topology_file}_{trajectory_file}".encode()).hexdigest()[:16]
            topo_path = os.path.join(CACHE_DIR, f"{cache_key}_top.pdb")
            traj_path = os.path.join(CACHE_DIR, f"{cache_key}_traj.xtc")
            
            if not os.path.exists(topo_path) or not os.path.exists(traj_path):
                minio_client.download_file(topology_file, topo_path)
                minio_client.download_file(trajectory_file, traj_path)
            
            cls._analyzers[trajectory_id] = ProteinAnalyzer(topo_path, traj_path)
            cls._file_paths[trajectory_id] = (topo_path, traj_path)
        
        return cls._analyzers[trajectory_id]
    
    @classmethod
    def invalidate(cls, trajectory_id: int):
        if trajectory_id in cls._file_paths:
            for path in cls._file_paths[trajectory_id]:
                if os.path.exists(path):
                    os.remove(path)
            del cls._file_paths[trajectory_id]
        if trajectory_id in cls._analyzers:
            del cls._analyzers[trajectory_id]


class TrajectoryResponse(BaseModel):
    id: int
    protein_id: int
    name: str
    num_frames: Optional[int]
    dt: float
    temperature: Optional[float]
    force_field: Optional[str]

    class Config:
        from_attributes = True


class KeyframeAnnotationCreate(BaseModel):
    frame_number: int
    label: str
    description: Optional[str] = None
    annotation_type: str = "generic"


class KeyframeAnnotationResponse(BaseModel):
    id: int
    protein_id: int
    trajectory_id: Optional[int]
    frame_number: int
    label: str
    description: Optional[str]
    annotation_type: str

    class Config:
        from_attributes = True


@router.get("/", response_model=List[TrajectoryResponse])
def list_trajectories(protein_id: Optional[int] = None, skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    query = db.query(models.Trajectory)
    if protein_id:
        query = query.filter(models.Trajectory.protein_id == protein_id)
    trajectories = query.offset(skip).limit(limit).all()
    return trajectories


@router.get("/{trajectory_id}", response_model=TrajectoryResponse)
def get_trajectory(trajectory_id: int, db: Session = Depends(get_db)):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    return trajectory


@router.post("/", response_model=TrajectoryResponse)
async def upload_trajectory(
    protein_id: int,
    name: str,
    dt: float = 1.0,
    temperature: Optional[float] = None,
    force_field: Optional[str] = None,
    topology_file: UploadFile = File(...),
    trajectory_file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    protein = db.query(models.Protein).filter(models.Protein.id == protein_id).first()
    if protein is None:
        raise HTTPException(status_code=404, detail="Protein not found")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as topo_tmp:
        topo_tmp.write(await topology_file.read())
        topology_path = topo_tmp.name
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.xtc') as traj_tmp:
        traj_tmp.write(await trajectory_file.read())
        trajectory_path = traj_tmp.name
    
    try:
        analyzer = ProteinAnalyzer(topology_path, trajectory_path)
        num_frames = analyzer.get_num_frames()
    except Exception as e:
        os.unlink(topology_path)
        os.unlink(trajectory_path)
        raise HTTPException(status_code=400, detail=f"Invalid trajectory files: {str(e)}")
    
    random_suffix = os.urandom(4).hex()
    topo_object = f"trajectories/{protein_id}/{name}_{random_suffix}_top.pdb"
    traj_object = f"trajectories/{protein_id}/{name}_{random_suffix}_traj.xtc"
    
    minio_client.upload_file(topology_path, topo_object)
    minio_client.upload_file(trajectory_path, traj_object)
    
    os.unlink(topology_path)
    os.unlink(trajectory_path)
    
    db_trajectory = models.Trajectory(
        protein_id=protein_id,
        name=name,
        topology_file=topo_object,
        trajectory_file=traj_object,
        num_frames=num_frames,
        dt=dt,
        temperature=temperature,
        force_field=force_field
    )
    db.add(db_trajectory)
    db.commit()
    db.refresh(db_trajectory)
    
    return db_trajectory


@router.get("/{trajectory_id}/frame/{frame_number}")
def get_trajectory_frame(
    trajectory_id: int,
    frame_number: int,
    selection: str = "all",
    db: Session = Depends(get_db)
):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    if frame_number < 0 or frame_number >= trajectory.num_frames:
        raise HTTPException(status_code=400, detail="Invalid frame number")
    
    try:
        analyzer = TrajectoryCache.get_analyzer(trajectory_id, trajectory.topology_file, trajectory.trajectory_file)
        result = analyzer.get_frame_coordinates(frame_number, selection)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Frame extraction failed: {str(e)}")
    
    return result


@router.get("/{trajectory_id}/frames")
def get_trajectory_frames(
    trajectory_id: int,
    start_frame: int,
    end_frame: int,
    step: int = 1,
    selection: str = "backbone",
    db: Session = Depends(get_db)
):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    if start_frame < 0 or end_frame > trajectory.num_frames or start_frame >= end_frame:
        raise HTTPException(status_code=400, detail="Invalid frame range")
    
    max_frames_per_request = 200
    requested_frames = (end_frame - start_frame + step - 1) // step
    if requested_frames > max_frames_per_request:
        raise HTTPException(
            status_code=400, 
            detail=f"Too many frames requested. Maximum {max_frames_per_request} frames per request."
        )
    
    try:
        analyzer = TrajectoryCache.get_analyzer(trajectory_id, trajectory.topology_file, trajectory.trajectory_file)
        result = analyzer.get_trajectory_frames(start_frame, end_frame, step, selection)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Frame extraction failed: {str(e)}")
    
    return result


@router.get("/{trajectory_id}/slice")
def extract_trajectory_slice(
    trajectory_id: int,
    start_frame: int,
    end_frame: int,
    step: int = 1,
    db: Session = Depends(get_db)
):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    if start_frame < 0 or end_frame > trajectory.num_frames or start_frame >= end_frame:
        raise HTTPException(status_code=400, detail="Invalid frame range")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as topo_tmp:
        minio_client.download_file(trajectory.topology_file, topo_tmp.name)
        topology_path = topo_tmp.name
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.xtc') as traj_tmp:
        minio_client.download_file(trajectory.trajectory_file, traj_tmp.name)
        trajectory_path = traj_tmp.name
    
    try:
        analyzer = ProteinAnalyzer(topology_path, trajectory_path)
        output_path = analyzer.extract_trajectory_slice(start_frame, end_frame, step)
        
        if not os.path.exists(output_path):
            raise HTTPException(status_code=500, detail="Slice extraction failed")
    except Exception as e:
        os.unlink(topology_path)
        os.unlink(trajectory_path)
        raise HTTPException(status_code=500, detail=f"Slice extraction failed: {str(e)}")
    
    os.unlink(topology_path)
    os.unlink(trajectory_path)
    
    return FileResponse(
        output_path,
        media_type="application/octet-stream",
        filename=f"trajectory_slice_{start_frame}_{end_frame}.xtc"
    )


@router.post("/{trajectory_id}/keyframes", response_model=KeyframeAnnotationResponse)
def add_keyframe_annotation(
    trajectory_id: int,
    annotation: KeyframeAnnotationCreate,
    db: Session = Depends(get_db)
):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    if annotation.frame_number < 0 or annotation.frame_number >= trajectory.num_frames:
        raise HTTPException(status_code=400, detail="Invalid frame number")
    
    db_annotation = models.KeyframeAnnotation(
        protein_id=trajectory.protein_id,
        trajectory_id=trajectory_id,
        frame_number=annotation.frame_number,
        label=annotation.label,
        description=annotation.description,
        annotation_type=annotation.annotation_type
    )
    db.add(db_annotation)
    db.commit()
    db.refresh(db_annotation)
    
    return db_annotation


@router.get("/{trajectory_id}/keyframes", response_model=List[KeyframeAnnotationResponse])
def list_keyframe_annotations(
    trajectory_id: int,
    db: Session = Depends(get_db)
):
    annotations = db.query(models.KeyframeAnnotation).filter(
        models.KeyframeAnnotation.trajectory_id == trajectory_id
    ).all()
    return annotations


@router.delete("/keyframes/{annotation_id}")
def delete_keyframe_annotation(
    annotation_id: int,
    db: Session = Depends(get_db)
):
    annotation = db.query(models.KeyframeAnnotation).filter(models.KeyframeAnnotation.id == annotation_id).first()
    if annotation is None:
        raise HTTPException(status_code=404, detail="Annotation not found")
    
    db.delete(annotation)
    db.commit()
    
    return {"message": "Annotation deleted successfully"}


@router.delete("/{trajectory_id}")
def delete_trajectory(trajectory_id: int, db: Session = Depends(get_db)):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    TrajectoryCache.invalidate(trajectory_id)
    
    minio_client.delete_file(trajectory.topology_file)
    minio_client.delete_file(trajectory.trajectory_file)
    
    db.delete(trajectory)
    db.commit()
    
    return {"message": "Trajectory deleted successfully"}
