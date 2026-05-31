from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Text, Boolean
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from .database import Base


class Protein(Base):
    __tablename__ = "proteins"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), index=True)
    pdb_id = Column(String(10), unique=True, index=True)
    description = Column(Text, nullable=True)
    sequence = Column(Text)
    num_residues = Column(Integer)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
    
    trajectories = relationship("Trajectory", back_populates="protein")
    annotations = relationship("KeyframeAnnotation", back_populates="protein")
    docking_runs = relationship("DockingRun", back_populates="protein")
    mutation_analyses = relationship("MutationAnalysis", back_populates="protein")


class Trajectory(Base):
    __tablename__ = "trajectories"
    
    id = Column(Integer, primary_key=True, index=True)
    protein_id = Column(Integer, ForeignKey("proteins.id"))
    name = Column(String(255))
    topology_file = Column(String(500))
    trajectory_file = Column(String(500))
    num_frames = Column(Integer)
    dt = Column(Float, default=1.0)
    temperature = Column(Float, nullable=True)
    force_field = Column(String(100), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    
    protein = relationship("Protein", back_populates="trajectories")
    analysis_results = relationship("AnalysisResult", back_populates="trajectory")


class AnalysisResult(Base):
    __tablename__ = "analysis_results"
    
    id = Column(Integer, primary_key=True, index=True)
    trajectory_id = Column(Integer, ForeignKey("trajectories.id"))
    analysis_type = Column(String(50))
    result_data = Column(Text)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    
    trajectory = relationship("Trajectory", back_populates="analysis_results")


class KeyframeAnnotation(Base):
    __tablename__ = "keyframe_annotations"
    
    id = Column(Integer, primary_key=True, index=True)
    protein_id = Column(Integer, ForeignKey("proteins.id"))
    trajectory_id = Column(Integer, ForeignKey("trajectories.id"), nullable=True)
    frame_number = Column(Integer)
    label = Column(String(255))
    description = Column(Text, nullable=True)
    annotation_type = Column(String(50))
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    
    protein = relationship("Protein", back_populates="annotations")


class DockingRun(Base):
    __tablename__ = "docking_runs"
    
    id = Column(Integer, primary_key=True, index=True)
    protein_id = Column(Integer, ForeignKey("proteins.id"))
    ligand_name = Column(String(255), nullable=True)
    ligand_smiles = Column(Text, nullable=True)
    ligand_file = Column(String(500), nullable=True)
    center_x = Column(Float)
    center_y = Column(Float)
    center_z = Column(Float)
    size_x = Column(Float, default=20.0)
    size_y = Column(Float, default=20.0)
    size_z = Column(Float, default=20.0)
    exhaustiveness = Column(Integer, default=8)
    num_modes = Column(Integer, default=9)
    status = Column(String(50), default="pending")
    best_affinity = Column(Float, nullable=True)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    completed_at = Column(DateTime(timezone=True), nullable=True)
    
    protein = relationship("Protein", back_populates="docking_runs")
    poses = relationship("DockingPose", back_populates="docking_run", cascade="all, delete-orphan")


class DockingPose(Base):
    __tablename__ = "docking_poses"
    
    id = Column(Integer, primary_key=True, index=True)
    docking_run_id = Column(Integer, ForeignKey("docking_runs.id"))
    pose_index = Column(Integer)
    affinity = Column(Float)
    rmsd_lb = Column(Float, nullable=True)
    rmsd_ub = Column(Float, nullable=True)
    coordinates = Column(Text)
    pose_data = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    
    docking_run = relationship("DockingRun", back_populates="poses")


class MutationAnalysis(Base):
    __tablename__ = "mutation_analyses"
    
    id = Column(Integer, primary_key=True, index=True)
    protein_id = Column(Integer, ForeignKey("proteins.id"))
    residue_number = Column(Integer)
    original_amino_acid = Column(String(3))
    mutated_amino_acid = Column(String(3))
    chain = Column(String(10), default="A")
    status = Column(String(50), default="pending")
    ddg = Column(Float, nullable=True)
    stability_change = Column(String(50), nullable=True)
    plddt_score = Column(Float, nullable=True)
    mutant_pdb_file = Column(String(500), nullable=True)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    completed_at = Column(DateTime(timezone=True), nullable=True)
    
    protein = relationship("Protein", back_populates="mutation_analyses")
    residue_changes = relationship("MutationResidueChange", back_populates="mutation_analysis", cascade="all, delete-orphan")


class MutationResidueChange(Base):
    __tablename__ = "mutation_residue_changes"
    
    id = Column(Integer, primary_key=True, index=True)
    mutation_analysis_id = Column(Integer, ForeignKey("mutation_analyses.id"))
    residue_number = Column(Integer)
    original_aa = Column(String(3))
    mutated_aa = Column(String(3))
    chain = Column(String(10), default="A")
    rmsd = Column(Float)
    displacement = Column(Float)
    secondary_structure_change = Column(Boolean, default=False)
    
    mutation_analysis = relationship("MutationAnalysis", back_populates="residue_changes")
