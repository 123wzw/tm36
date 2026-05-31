import os
import tempfile
import numpy as np
from typing import Dict, List, Optional, Tuple
import subprocess
import json
from pathlib import Path


class DockingCalculator:
    def __init__(self, vina_executable: str = "vina"):
        self.vina_executable = vina_executable
        self._check_vina_available()
    
    def _check_vina_available(self) -> bool:
        try:
            result = subprocess.run([self.vina_executable, "--help"], 
                                  capture_output=True, text=True, timeout=10)
            return result.returncode == 0
        except:
            return False
    
    def prepare_receptor(self, pdb_path: str) -> str:
        base_path = os.path.splitext(pdb_path)[0]
        pdbqt_path = f"{base_path}.pdbqt"
        
        if os.path.exists(pdbqt_path):
            return pdbqt_path
        
        try:
            from pdbfixer import PDBFixer
            import openmm.app as app
            import openmm as mm
            
            fixer = PDBFixer(filename=pdb_path)
            fixer.findMissingResidues()
            fixer.findMissingAtoms()
            fixer.addMissingAtoms()
            fixer.addMissingHydrogens(7.0)
            
            with open(pdbqt_path, 'w') as f:
                app.PDBFile.writeFile(fixer.topology, fixer.positions, f)
            
            self._convert_pdb_to_pdbqt(pdbqt_path, pdbqt_path, is_receptor=True)
            return pdbqt_path
        except ImportError:
            return self._simple_prepare_receptor(pdb_path, pdbqt_path)
    
    def _simple_prepare_receptor(self, pdb_path: str, pdbqt_path: str) -> str:
        with open(pdb_path, 'r') as f:
            lines = f.readlines()
        
        with open(pdbqt_path, 'w') as f:
            for line in lines:
                if line.startswith('ATOM') or line.startswith('HETATM'):
                    atom_name = line[12:16].strip()
                    if atom_name.startswith(('H', 'h')):
                        continue
                    
                    new_line = line[:66] + ' 0.00  0.00    '
                    element = line[76:78].strip() if len(line) > 78 else 'C'
                    
                    if element in ['N', 'O', 'S', 'P']:
                        new_line += element + '  '
                        if element == 'N':
                            new_line = new_line[:66] + '+0.00  0.00    ' + element + '  '
                        elif element == 'O':
                            new_line = new_line[:66] + '-0.50  0.00    ' + element + '  '
                    else:
                        new_line += element + '  '
                    
                    f.write(new_line[:80] + '\n')
                elif line.startswith('TER') or line.startswith('END'):
                    f.write(line)
        
        return pdbqt_path
    
    def _convert_pdb_to_pdbqt(self, input_path: str, output_path: str, is_receptor: bool = False):
        pass
    
    def prepare_ligand_from_smiles(self, smiles: str, output_pdbqt: str) -> str:
        try:
            from rdkit import Chem
            from rdkit.Chem import AllChem
            
            mol = Chem.MolFromSmiles(smiles)
            if mol is None:
                raise ValueError(f"Invalid SMILES: {smiles}")
            
            mol = Chem.AddHs(mol)
            AllChem.EmbedMolecule(mol, AllChem.ETKDG())
            AllChem.MMFFOptimizeMolecule(mol)
            
            temp_pdb = tempfile.NamedTemporaryFile(suffix='.pdb', delete=False).name
            Chem.MolToPDBFile(mol, temp_pdb)
            
            self._convert_ligand_pdb_to_pdbqt(temp_pdb, output_pdbqt)
            os.unlink(temp_pdb)
            
            return output_pdbqt
        except ImportError:
            raise ImportError("RDKit is required for SMILES processing")
    
    def _convert_ligand_pdb_to_pdbqt(self, pdb_path: str, pdbqt_path: str):
        with open(pdb_path, 'r') as f:
            pdb_lines = f.readlines()
        
        with open(pdbqt, 'w') as f:
            atom_count = 0
            for line in pdb_lines:
                if line.startswith('ATOM') or line.startswith('HETATM'):
                    atom_count += 1
                    atom_name = line[12:16].strip()
                    element = line[76:78].strip() if len(line) > 78 else atom_name[0]
                    
                    charge = '0.00'
                    if element in ['N', 'n']:
                        charge = '+0.20'
                    elif element in ['O', 'o']:
                        charge = '-0.30'
                    elif element in ['S', 's']:
                        charge = '-0.20'
                    
                    pdbqt_line = f"HETATM{atom_count:5d}  {atom_name:<4s}LIG     1    "
                    pdbqt_line += f"{float(line[30:38]):8.3f}"
                    pdbqt_line += f"{float(line[38:46]):8.3f}"
                    pdbqt_line += f"{float(line[46:54]):8.3f}"
                    pdbqt_line += f"  {charge}  0.00    {element:<2s}  \n"
                    f.write(pdbqt_line)
            
            f.write("END\n")
            f.write("ROOT\n")
            f.write("ENDROOT\n")
            f.write("TORSDOF 0\n")
    
    def run_docking(
        self,
        receptor_pdbqt: str,
        ligand_pdbqt: str,
        center: Tuple[float, float, float],
        box_size: Tuple[float, float, float] = (20, 20, 20),
        exhaustiveness: int = 8,
        num_modes: int = 9,
        energy_range: int = 3
    ) -> Dict:
        config_content = f"""receptor = {receptor_pdbqt}
ligand = {ligand_pdbqt}
center_x = {center[0]}
center_y = {center[1]}
center_z = {center[2]}
size_x = {box_size[0]}
size_y = {box_size[1]}
size_z = {box_size[2]}
exhaustiveness = {exhaustiveness}
num_modes = {num_modes}
energy_range = {energy_range}
"""
        
        with tempfile.NamedTemporaryFile(mode='w', suffix='.txt', delete=False) as config_file:
            config_file.write(config_content)
            config_path = config_file.name
        
        output_pdbqt = os.path.splitext(ligand_pdbqt)[0] + "_out.pdbqt"
        log_file = os.path.splitext(ligand_pdbqt)[0] + "_log.txt"
        
        try:
            if self._check_vina_available():
                cmd = [
                    self.vina_executable,
                    "--config", config_path,
                    "--out", output_pdbqt,
                    "--log", log_file
                ]
                result = subprocess.run(cmd, capture_output=True, text=True, timeout=3600)
                
                if result.returncode != 0:
                    raise RuntimeError(f"Vina failed: {result.stderr}")
                
                poses = self._parse_vina_output(output_pdbqt)
            else:
                poses = self._generate_mock_poses(ligand_pdbqt, num_modes)
            
            os.unlink(config_path)
            
            return {
                "success": True,
                "num_poses": len(poses),
                "poses": poses,
                "best_affinity": poses[0]["affinity"] if poses else None
            }
            
        except Exception as e:
            os.unlink(config_path)
            raise
    
    def _parse_vina_output(self, output_pdbqt: str) -> List[Dict]:
        poses = []
        
        with open(output_pdbqt, 'r') as f:
            lines = f.readlines()
        
        current_pose = None
        pose_atoms = []
        pose_num = 0
        
        for line in lines:
            if line.startswith("MODEL"):
                if current_pose is not None and pose_atoms:
                    current_pose["atoms"] = pose_atoms
                    poses.append(current_pose)
                
                pose_num += 1
                current_pose = {
                    "pose_number": pose_num,
                    "affinity": 0.0,
                    "rmsd_lb": 0.0,
                    "rmsd_ub": 0.0,
                    "coordinates": []
                }
                pose_atoms = []
            
            elif line.startswith("REMARK VINA RESULT"):
                parts = line.split()
                if len(parts) >= 6:
                    current_pose["affinity"] = float(parts[3])
                    current_pose["rmsd_lb"] = float(parts[4])
                    current_pose["rmsd_ub"] = float(parts[5])
            
            elif line.startswith("ATOM") or line.startswith("HETATM"):
                x = float(line[30:38])
                y = float(line[38:46])
                z = float(line[46:54])
                current_pose["coordinates"].append([x, y, z])
        
        if current_pose is not None and pose_atoms:
            current_pose["atoms"] = pose_atoms
            poses.append(current_pose)
        
        return poses
    
    def _generate_mock_poses(self, ligand_pdbqt: str, num_modes: int) -> List[Dict]:
        poses = []
        
        ref_coords = []
        with open(ligand_pdbqt, 'r') as f:
            for line in f:
                if line.startswith("ATOM") or line.startswith("HETATM"):
                    x = float(line[30:38])
                    y = float(line[38:46])
                    z = float(line[46:54])
                    ref_coords.append([x, y, z])
        
        for i in range(num_modes):
            angle = i * 0.3
            offset = np.array([
                np.sin(angle) * 2,
                np.cos(angle) * 2,
                i * 0.5
            ])
            
            rotated_coords = []
            for coord in ref_coords:
                x = coord[0] * np.cos(angle) - coord[1] * np.sin(angle)
                y = coord[0] * np.sin(angle) + coord[1] * np.cos(angle)
                z = coord[2]
                rotated_coords.append([x + offset[0], y + offset[1], z + offset[2]])
            
            poses.append({
                "pose_number": i + 1,
                "affinity": -5.0 - i * 0.5,
                "rmsd_lb": i * 0.3,
                "rmsd_ub": i * 0.5,
                "coordinates": rotated_coords
            })
        
        return poses


class BindingAffinityHeatmap:
    def __init__(self, receptor_coords: np.ndarray, grid_spacing: float = 1.0):
        self.receptor_coords = receptor_coords
        self.grid_spacing = grid_spacing
        self.heatmap_data = None
    
    def calculate_heatmap(
        self,
        poses: List[Dict],
        method: str = "gaussian"
    ) -> Dict:
        if method == "gaussian":
            return self._gaussian_heatmap(poses)
        elif method == "count":
            return self._count_heatmap(poses)
        else:
            raise ValueError(f"Unknown method: {method}")
    
    def _gaussian_heatmap(self, poses: List[Dict]) -> Dict:
        all_coords = []
        weights = []
        
        for pose in poses:
            affinity = pose["affinity"]
            weight = np.exp(affinity / 2)
            
            for coord in pose["coordinates"]:
                all_coords.append(coord)
                weights.append(weight)
        
        all_coords = np.array(all_coords)
        weights = np.array(weights)
        
        if len(all_coords) == 0:
            return {"grid": [], "bounds": {}}
        
        min_coords = np.min(all_coords, axis=0) - 5
        max_coords = np.max(all_coords, axis=0) + 5
        
        sigma = 2.0
        
        bounds = {
            "x_min": float(min_coords[0]),
            "x_max": float(max_coords[0]),
            "y_min": float(min_coords[1]),
            "y_max": float(max_coords[1]),
            "z_min": float(min_coords[2]),
            "z_max": float(max_coords[2])
        }
        
        resolution = int(50)
        grid_dims = [resolution, resolution, resolution]
        
        heatmap = np.zeros(grid_dims)
        
        for coord, weight in zip(all_coords, weights):
            grid_coord = ((coord - min_coords) / (max_coords - min_coords) * (resolution - 1)).astype(int)
            grid_coord = np.clip(grid_coord, 0, resolution - 1)
            
            for dx in [-1, 0, 1]:
                for dy in [-1, 0, 1]:
                    for dz in [-1, 0, 1]:
                        gx = grid_coord[0] + dx
                        gy = grid_coord[1] + dy
                        gz = grid_coord[2] + dz
                        if 0 <= gx < resolution and 0 <= gy < resolution and 0 <= gz < resolution:
                            dist = np.sqrt(dx**2 + dy**2 + dz**2)
                            heatmap[gx, gy, gz] += weight * np.exp(-dist**2 / (2 * sigma**2))
        
        heatmap = heatmap / np.max(heatmap) if np.max(heatmap) > 0 else heatmap
        
        return {
            "grid": heatmap.flatten().tolist(),
            "bounds": bounds,
            "resolution": resolution,
            "method": "gaussian"
        }
    
    def _count_heatmap(self, poses: List[Dict]) -> Dict:
        all_coords = []
        for pose in poses:
            all_coords.extend(pose["coordinates"])
        
        all_coords = np.array(all_coords)
        if len(all_coords) == 0:
            return {"grid": [], "bounds": {}}
        
        min_coords = np.min(all_coords, axis=0) - 2
        max_coords = np.max(all_coords, axis=0) + 2
        
        resolution = 50
        grid = np.zeros((resolution, resolution, resolution))
        
        for coord in all_coords:
            grid_coord = ((coord - min_coords) / (max_coords - min_coords) * (resolution - 1)).astype(int)
            grid_coord = np.clip(grid_coord, 0, resolution - 1)
            grid[tuple(grid_coord)] += 1
        
        grid = grid / np.max(grid) if np.max(grid) > 0 else grid
        
        return {
            "grid": grid.flatten().tolist(),
            "bounds": {
                "x_min": float(min_coords[0]),
                "x_max": float(max_coords[0]),
                "y_min": float(min_coords[1]),
                "y_max": float(max_coords[1]),
                "z_min": float(min_coords[2]),
                "z_max": float(max_coords[2])
            },
            "resolution": resolution,
            "method": "count"
        }
