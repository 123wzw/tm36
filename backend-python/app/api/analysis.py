from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import Optional
import tempfile
import os
import json
import httpx

from ..database import get_db
from .. import models
from ..storage import minio_client
from ..analysis.protein_analysis import ProteinAnalyzer
from ..config import settings

router = APIRouter()


@router.get("/rmsd/{trajectory_id}")
def compute_rmsd(
    trajectory_id: int,
    selection: str = "backbone",
    reference_frame: int = 0,
    db: Session = Depends(get_db)
):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as topo_tmp:
        minio_client.download_file(trajectory.topology_file, topo_tmp.name)
        topology_path = topo_tmp.name
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.xtc') as traj_tmp:
        minio_client.download_file(trajectory.trajectory_file, traj_tmp.name)
        trajectory_path = traj_tmp.name
    
    try:
        analyzer = ProteinAnalyzer(topology_path, trajectory_path)
        result = analyzer.compute_rmsd(selection, reference_frame)
        
        db_result = models.AnalysisResult(
            trajectory_id=trajectory_id,
            analysis_type="rmsd",
            result_data=json.dumps(result)
        )
        db.add(db_result)
        db.commit()
    except Exception as e:
        os.unlink(topology_path)
        os.unlink(trajectory_path)
        raise HTTPException(status_code=500, detail=f"RMSD computation failed: {str(e)}")
    
    os.unlink(topology_path)
    os.unlink(trajectory_path)
    
    return result


@router.get("/rmsf/{trajectory_id}")
def compute_rmsf(
    trajectory_id: int,
    selection: str = "name CA",
    db: Session = Depends(get_db)
):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as topo_tmp:
        minio_client.download_file(trajectory.topology_file, topo_tmp.name)
        topology_path = topo_tmp.name
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.xtc') as traj_tmp:
        minio_client.download_file(trajectory.trajectory_file, traj_tmp.name)
        trajectory_path = traj_tmp.name
    
    try:
        analyzer = ProteinAnalyzer(topology_path, trajectory_path)
        result = analyzer.compute_rmsf(selection)
        
        db_result = models.AnalysisResult(
            trajectory_id=trajectory_id,
            analysis_type="rmsf",
            result_data=json.dumps(result)
        )
        db.add(db_result)
        db.commit()
    except Exception as e:
        os.unlink(topology_path)
        os.unlink(trajectory_path)
        raise HTTPException(status_code=500, detail=f"RMSF computation failed: {str(e)}")
    
    os.unlink(topology_path)
    os.unlink(trajectory_path)
    
    return result


@router.get("/dssp/{trajectory_id}")
def compute_dssp(
    trajectory_id: int,
    db: Session = Depends(get_db)
):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as topo_tmp:
        minio_client.download_file(trajectory.topology_file, topo_tmp.name)
        topology_path = topo_tmp.name
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.xtc') as traj_tmp:
        minio_client.download_file(trajectory.trajectory_file, traj_tmp.name)
        trajectory_path = traj_tmp.name
    
    try:
        analyzer = ProteinAnalyzer(topology_path, trajectory_path)
        result = analyzer.compute_dssp()
        
        db_result = models.AnalysisResult(
            trajectory_id=trajectory_id,
            analysis_type="dssp",
            result_data=json.dumps(result)
        )
        db.add(db_result)
        db.commit()
    except Exception as e:
        os.unlink(topology_path)
        os.unlink(trajectory_path)
        raise HTTPException(status_code=500, detail=f"DSSP computation failed: {str(e)}")
    
    os.unlink(topology_path)
    os.unlink(trajectory_path)
    
    return result


@router.get("/rg/{trajectory_id}")
def compute_radius_of_gyration(
    trajectory_id: int,
    db: Session = Depends(get_db)
):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as topo_tmp:
        minio_client.download_file(trajectory.topology_file, topo_tmp.name)
        topology_path = topo_tmp.name
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.xtc') as traj_tmp:
        minio_client.download_file(trajectory.trajectory_file, traj_tmp.name)
        trajectory_path = traj_tmp.name
    
    try:
        analyzer = ProteinAnalyzer(topology_path, trajectory_path)
        result = analyzer.compute_radius_of_gyration()
        
        db_result = models.AnalysisResult(
            trajectory_id=trajectory_id,
            analysis_type="radius_of_gyration",
            result_data=json.dumps(result)
        )
        db.add(db_result)
        db.commit()
    except Exception as e:
        os.unlink(topology_path)
        os.unlink(trajectory_path)
        raise HTTPException(status_code=500, detail=f"RG computation failed: {str(e)}")
    
    os.unlink(topology_path)
    os.unlink(trajectory_path)
    
    return result


@router.get("/contact-map/{trajectory_id}")
async def compute_contact_map(
    trajectory_id: int,
    frame: int = 0,
    cutoff: float = 8.0,
    db: Session = Depends(get_db)
):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as topo_tmp:
        minio_client.download_file(trajectory.topology_file, topo_tmp.name)
        topology_path = topo_tmp.name
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.xtc') as traj_tmp:
        minio_client.download_file(trajectory.trajectory_file, traj_tmp.name)
        trajectory_path = traj_tmp.name
    
    try:
        async with httpx.AsyncClient(timeout=300.0) as client:
            with open(topology_path, 'rb') as topo_file, open(trajectory_path, 'rb') as traj_file:
                files = {
                    'topology': ('topology.pdb', topo_file),
                    'trajectory': ('trajectory.xtc', traj_file)
                }
                data = {'frame': frame, 'cutoff': cutoff}
                response = await client.post(
                    f"{settings.CPP_SERVICE_URL}/contact-map",
                    files=files,
                    data=data
                )
                response.raise_for_status()
                result = response.json()
    except httpx.HTTPError as e:
        os.unlink(topology_path)
        os.unlink(trajectory_path)
        raise HTTPException(status_code=500, detail=f"C++ service error: {str(e)}")
    
    os.unlink(topology_path)
    os.unlink(trajectory_path)
    
    return result


@router.get("/pca/{trajectory_id}")
async def compute_pca(
    trajectory_id: int,
    n_components: int = 2,
    selection: str = "name CA",
    db: Session = Depends(get_db)
):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as topo_tmp:
        minio_client.download_file(trajectory.topology_file, topo_tmp.name)
        topology_path = topo_tmp.name
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.xtc') as traj_tmp:
        minio_client.download_file(trajectory.trajectory_file, traj_tmp.name)
        trajectory_path = traj_tmp.name
    
    try:
        async with httpx.AsyncClient(timeout=300.0) as client:
            with open(topology_path, 'rb') as topo_file, open(trajectory_path, 'rb') as traj_file:
                files = {
                    'topology': ('topology.pdb', topo_file),
                    'trajectory': ('trajectory.xtc', traj_file)
                }
                data = {'n_components': n_components, 'selection': selection}
                response = await client.post(
                    f"{settings.CPP_SERVICE_URL}/pca",
                    files=files,
                    data=data
                )
                response.raise_for_status()
                result = response.json()
    except httpx.HTTPError as e:
        os.unlink(topology_path)
        os.unlink(trajectory_path)
        raise HTTPException(status_code=500, detail=f"C++ service error: {str(e)}")
    
    os.unlink(topology_path)
    os.unlink(trajectory_path)
    
    return result


@router.get("/fes/{trajectory_id}")
async def compute_fes(
    trajectory_id: int,
    n_bins: int = 50,
    temperature: float = 300.0,
    db: Session = Depends(get_db)
):
    trajectory = db.query(models.Trajectory).filter(models.Trajectory.id == trajectory_id).first()
    if trajectory is None:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdb') as topo_tmp:
        minio_client.download_file(trajectory.topology_file, topo_tmp.name)
        topology_path = topo_tmp.name
    
    with tempfile.NamedTemporaryFile(delete=False, suffix='.xtc') as traj_tmp:
        minio_client.download_file(trajectory.trajectory_file, traj_tmp.name)
        trajectory_path = traj_tmp.name
    
    try:
        async with httpx.AsyncClient(timeout=300.0) as client:
            with open(topology_path, 'rb') as topo_file, open(trajectory_path, 'rb') as traj_file:
                files = {
                    'topology': ('topology.pdb', topo_file),
                    'trajectory': ('trajectory.xtc', traj_file)
                }
                data = {'n_bins': n_bins, 'temperature': temperature}
                response = await client.post(
                    f"{settings.CPP_SERVICE_URL}/fes",
                    files=files,
                    data=data
                )
                response.raise_for_status()
                result = response.json()
    except httpx.HTTPError as e:
        os.unlink(topology_path)
        os.unlink(trajectory_path)
        raise HTTPException(status_code=500, detail=f"C++ service error: {str(e)}")
    
    os.unlink(topology_path)
    os.unlink(trajectory_path)
    
    return result
