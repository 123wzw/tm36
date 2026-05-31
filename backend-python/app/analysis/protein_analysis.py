import MDAnalysis as mda
from MDAnalysis.analysis import rms, align
from MDAnalysis.analysis.dssp import DSSP
import numpy as np
import os
import tempfile
from typing import Dict, List, Optional, Tuple
import json


class ProteinAnalyzer:
    def __init__(self, topology_path: str, trajectory_path: Optional[str] = None):
        self.topology_path = topology_path
        self.trajectory_path = trajectory_path
        
        if trajectory_path:
            self.universe = mda.Universe(topology_path, trajectory_path)
        else:
            self.universe = mda.Universe(topology_path)
        
        self.ca_selection = "name CA"
        self.backbone_selection = "backbone"
    
    def compute_rmsd(self, 
                     selection: str = "backbone", 
                     reference_frame: int = 0,
                     align_first: bool = True) -> Dict:
        if self.trajectory_path is None:
            raise ValueError("Trajectory file required for RMSD calculation")
        
        if align_first:
            align.AlignTraj(self.universe, self.universe, select=selection, in_memory=True).run()
        
        R = rms.RMSD(self.universe, select=selection, ref_frame=reference_frame).run()
        
        times = R.results.rmsd[:, 0]
        rmsd_values = R.results.rmsd[:, 2]
        
        return {
            "time_ns": times.tolist(),
            "rmsd": rmsd_values.tolist(),
            "mean": float(np.mean(rmsd_values)),
            "std": float(np.std(rmsd_values)),
            "unit": "A",
            "selection": selection
        }
    
    def compute_rmsf(self, selection: str = "name CA") -> Dict:
        if self.trajectory_path is None:
            raise ValueError("Trajectory file required for RMSF calculation")
        
        aligner = align.AlignTraj(self.universe, self.universe, select="name CA", in_memory=True)
        aligner.run()
        
        R = rms.RMSF(self.universe.select_atoms(selection)).run()
        
        residues = []
        for atom in self.universe.select_atoms(selection):
            residues.append(atom.residue.resid)
        
        return {
            "residues": residues,
            "rmsf": R.results.rmsf.tolist(),
            "mean": float(np.mean(R.results.rmsf)),
            "unit": "A",
            "selection": selection
        }
    
    def compute_dssp(self) -> Dict:
        if self.trajectory_path is None:
            try:
                from MDAnalysis.analysis.dssp import make_dssp_dict
                dssp_dict = make_dssp_dict(self.topology_path)
                dssp_data = dssp_dict[list(dssp_dict.keys())[0]]
                residues = [res[1][0] for res in dssp_data.items()]
                sec_struct = [res[1][1] for res in dssp_data.items()]
                
                return {
                    "residues": residues,
                    "secondary_structure": sec_struct,
                    "ss_counts": self._count_ss(sec_struct),
                    "single_frame": True
                }
            except:
                return {"error": "DSSP computation failed"}
        
        try:
            dssp = DSSP(self.universe).run()
            ss_results = dssp.results.dssp
            
            residues = list(range(len(ss_results[0])))
            ss_by_frame = [list(frame) for frame in ss_results]
            
            ss_counts_per_frame = []
            for frame in ss_results:
                ss_counts_per_frame.append(self._count_ss(list(frame)))
            
            return {
                "residues": residues,
                "secondary_structure_by_frame": ss_by_frame,
                "ss_counts_per_frame": ss_counts_per_frame,
                "num_frames": len(ss_by_frame),
                "single_frame": False
            }
        except Exception as e:
            return {"error": f"DSSP computation failed: {str(e)}"}
    
    def _count_ss(self, ss_list: List[str]) -> Dict[str, int]:
        counts = {
            "helix": 0,
            "sheet": 0,
            "coil": 0,
            "turn": 0,
            "bend": 0,
            "other": 0
        }
        for ss in ss_list:
            if ss in ['H', 'G', 'I']:
                counts["helix"] += 1
            elif ss in ['E', 'B']:
                counts["sheet"] += 1
            elif ss == 'T':
                counts["turn"] += 1
            elif ss == 'S':
                counts["bend"] += 1
            elif ss == 'C' or ss == '-':
                counts["coil"] += 1
            else:
                counts["other"] += 1
        return counts
    
    def get_frame_coordinates(self, frame: int = 0, selection: str = "all") -> Dict:
        self.universe.trajectory[frame]
        atoms = self.universe.select_atoms(selection)
        positions = atoms.positions.tolist()
        
        return {
            "frame": frame,
            "atoms": [atom.name for atom in atoms],
            "residues": [atom.residue.resname for atom in atoms],
            "resids": [atom.residue.resid for atom in atoms],
            "positions": positions
        }
    
    def extract_trajectory_slice(self, start_frame: int, end_frame: int, step: int = 1) -> str:
        if self.trajectory_path is None:
            raise ValueError("Trajectory file required")
        
        temp_dir = tempfile.mkdtemp()
        output_path = os.path.join(temp_dir, f"slice_{start_frame}_{end_frame}.xtc")
        
        with mda.Writer(output_path, self.universe.atoms.n_atoms) as W:
            for ts in self.universe.trajectory[start_frame:end_frame:step]:
                W.write(self.universe.atoms)
        
        return output_path
    
    def compute_radius_of_gyration(self) -> Dict:
        if self.trajectory_path is None:
            rg = self.universe.atoms.radius_of_gyration()
            return {
                "time_ns": [0],
                "rg": [float(rg)],
                "unit": "A"
            }
        
        rg_values = []
        times = []
        
        for ts in self.universe.trajectory:
            rg = self.universe.atoms.radius_of_gyration()
            rg_values.append(float(rg))
            times.append(ts.time)
        
        return {
            "time_ns": times,
            "rg": rg_values,
            "mean": float(np.mean(rg_values)),
            "std": float(np.std(rg_values)),
            "unit": "A"
        }
    
    def compute_sasa(self) -> Dict:
        try:
            from MDAnalysis.analysis import sasa as mda_sasa
            
            if self.trajectory_path is None:
                sasa_analyzer = mda_sasa.SASA(self.universe)
                sasa_analyzer.run()
                return {
                    "time_ns": [0],
                    "sasa": [float(sasa_analyzer.results.sasa[0])],
                    "unit": "A^2"
                }
            
            sasa_analyzer = mda_sasa.SASA(self.universe)
            sasa_analyzer.run()
            
            times = [ts.time for ts in self.universe.trajectory]
            
            return {
                "time_ns": times,
                "sasa": sasa_analyzer.results.sasa.tolist(),
                "mean": float(np.mean(sasa_analyzer.results.sasa)),
                "unit": "A^2"
            }
        except Exception as e:
            return {"error": f"SASA computation failed: {str(e)}"}
    
    def get_num_frames(self) -> int:
        if self.trajectory_path is None:
            return 1
        return len(self.universe.trajectory)
    
    def get_num_residues(self) -> int:
        return len(self.universe.residues)
    
    def get_frame_coordinates_compact(self, frame: int, selection: str = "all") -> np.ndarray:
        self.universe.trajectory[frame]
        atoms = self.universe.select_atoms(selection)
        return atoms.positions.astype(np.float32)
    
    def get_trajectory_frames(
        self,
        start_frame: int,
        end_frame: int,
        step: int = 1,
        selection: str = "backbone"
    ) -> Dict:
        if self.trajectory_path is None:
            raise ValueError("Trajectory file required")
        
        if start_frame < 0 or end_frame > self.get_num_frames() or start_frame >= end_frame:
            raise ValueError("Invalid frame range")
        
        atoms = self.universe.select_atoms(selection)
        n_atoms = len(atoms)
        n_frames = (end_frame - start_frame + step - 1) // step
        
        coords = np.zeros((n_frames, n_atoms, 3), dtype=np.float32)
        
        actual_frames = []
        for idx, ts in enumerate(self.universe.trajectory[start_frame:end_frame:step]):
            if idx >= n_frames:
                break
            coords[idx] = atoms.positions.astype(np.float32)
            actual_frames.append(ts.frame)
        
        coords_bytes = coords.tobytes()
        
        return {
            "start_frame": start_frame,
            "end_frame": end_frame,
            "step": step,
            "n_frames": n_frames,
            "n_atoms": n_atoms,
            "frames": actual_frames,
            "atoms": [atom.name for atom in atoms],
            "resids": [atom.residue.resid for atom in atoms],
            "coordinates_base64": coords_bytes.hex(),
            "dtype": "float32",
            "shape": [n_frames, n_atoms, 3]
        }
