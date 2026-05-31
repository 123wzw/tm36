import os
import tempfile
import numpy as np
from typing import Dict, List, Optional, Tuple
import json
from pathlib import Path


AMINO_ACIDS = {
    'A': 'ALA', 'R': 'ARG', 'N': 'ASN', 'D': 'ASP',
    'C': 'CYS', 'Q': 'GLN', 'E': 'GLU', 'G': 'GLY',
    'H': 'HIS', 'I': 'ILE', 'L': 'LEU', 'K': 'LYS',
    'M': 'MET', 'F': 'PHE', 'P': 'PRO', 'S': 'SER',
    'T': 'THR', 'W': 'TRP', 'Y': 'TYR', 'V': 'VAL'
}

AMINO_ACIDS_REV = {v: k for k, v in AMINO_ACIDS.items()}


class MutationAnalyzer:
    def __init__(self, pdb_path: str):
        self.pdb_path = pdb_path
        self._original_coords = None
        self._original_sequence = None
        self._load_pdb()
    
    def _load_pdb(self):
        self._original_coords = []
        self._original_sequence = []
        
        with open(self.pdb_path, 'r') as f:
            for line in f:
                if line.startswith('ATOM'):
                    atom_name = line[12:16].strip()
                    if atom_name == 'CA':
                        resname = line[17:20].strip()
                        resid = int(line[22:26].strip())
                        x = float(line[30:38])
                        y = float(line[38:46])
                        z = float(line[46:54])
                        
                        self._original_coords.append({
                            'resid': resid,
                            'resname': resname,
                            'x': x, 'y': y, 'z': z
                        })
                        self._original_sequence.append(resname)
    
    def get_sequence(self) -> List[str]:
        return self._original_sequence
    
    def get_residue_at_position(self, position: int) -> Optional[str]:
        if 0 <= position < len(self._original_sequence):
            return self._original_sequence[position]
        return None
    
    def mutate_residue(
        self,
        residue_number: int,
        new_residue: str,
        chain: str = "A"
    ) -> Dict:
        try:
            return self._mutate_with_simple_energy(
                residue_number,
                new_residue,
                chain
            )
        except ImportError:
            return self._mutate_placeholder(
                residue_number,
                new_residue,
                chain
            )
    
    def _mutate_with_simple_energy(
        self,
        residue_number: int,
        new_residue: str,
        chain: str
    ) -> Dict:
        wild_type = self.get_residue_at_position(residue_number - 1)
        
        if wild_type is None:
            raise ValueError(f"Residue {residue_number} not found")
        
        ddg = self._calculate_ddg_estimate(wild_type, new_residue, residue_number)
        
        mutant_coords = self._generate_mutant_coords(residue_number, new_residue)
        
        return {
            'success': True,
            'wild_type': wild_type,
            'mutant': new_residue,
            'residue_number': residue_number,
            'ddg': ddg,
            'stability_score': self._calculate_stability_score(wild_type, new_residue),
            'mutant_coords': mutant_coords,
            'residue_changes': self._calculate_residue_changes(mutant_coords)
        }
    
    def _calculate_ddg_estimate(self, wild_type: str, mutant: str, residue_number: int) -> float:
        residue_volumes = {
            'GLY': 60.1, 'ALA': 88.6, 'SER': 89.0,
            'CYS': 108.5, 'ASP': 111.1, 'PRO': 112.7, 'THR': 116.1,
            'ASN': 114.1, 'VAL': 140.0, 'GLN': 143.8, 'GLU': 138.4,
            'MET': 162.9, 'HIS': 153.2, 'ILE': 166.7, 'LYS': 168.6,
            'LEU': 166.7, 'ARG': 173.4, 'PHE': 189.9, 'TYR': 193.6,
            'TRP': 227.8
        }
        
        wt_vol = residue_volumes.get(wild_type, 150)
        mut_vol = residue_volumes.get(mutant, 150)
        
        volume_change = mut_vol - wt_vol
        
        hydrophobicity = {
            'ILE': 4.5, 'VAL': 4.2, 'LEU': 3.8, 'PHE': 2.8,
            'CYS': 2.5, 'MET': 1.9, 'ALA': 1.8, 'GLY': -0.4,
            'THR': -0.7, 'SER': -0.8, 'TRP': -0.9, 'TYR': -1.3,
            'HIS': -3.2, 'GLU': -3.5, 'GLN': -3.5, 'ASP': -3.5,
            'ASN': -3.5, 'LYS': -3.9, 'ARG': -4.5
        }
        
        wt_hydro = hydrophobicity.get(wild_type, 0)
        mut_hydro = hydrophobicity.get(mutant, 0)
        
        hydrophobicity_change = mut_hydro - wt_hydro
        
        ddg = volume_change * 0.02 + hydrophobicity_change * 0.5
        
        if wild_type in ['GLY', 'PRO'] and mutant in ['GLY', 'PRO']:
            ddg += 2.0
        
        return round(ddg, 2)
    
    def _calculate_stability_score(self, wild_type: str, mutant: str) -> float:
        blosum62 = {
            ('ALA', 'ALA'): 4, ('ALA', 'ARG'): -1, ('ALA', 'ASN'): -2, ('ALA', 'ASP'): -2,
            ('ALA', 'CYS'): 0, ('ALA', 'GLN'): -1, ('ALA', 'GLU'): -1, ('ALA', 'GLY'): 0,
            ('ALA', 'HIS'): -2, ('ALA', 'ILE'): -1, ('ALA', 'LEU'): -1,
            ('ALA', 'LYS'): -1, ('ALA', 'MET'): -1, ('ALA', 'PHE'): -2, ('ALA', 'PRO'): -1,
            ('ALA', 'SER'): 1, ('ALA', 'THR'): 0, ('ALA', 'TRP'): -3, ('ALA', 'TYR'): -2,
            ('ALA', 'VAL'): 0,
            ('VAL', 'VAL'): 4
        }
        
        key = (wild_type, mutant) if (wild_type, mutant) in blosum62 else (mutant, wild_type)
        score = blosum62.get(key, 0)
        
        normalized_score = (score + 4) / 8.0
        
        return round(normalized_score, 3)
    
    def _generate_mutant_coords(self, residue_number: int, new_residue: str) -> List[Dict]:
        mutant_coords = []
        
        for idx, residue in enumerate(self._original_coords):
            mutant_coords.append({
                'resid': residue['resid'],
                'resname': residue['resname'] if idx + 1 != residue_number else new_residue,
                'x': residue['x'],
                'y': residue['y'],
                'z': residue['z'],
                'changed': idx + 1 == residue_number
            })
        
        if 1 <= residue_number <= len(self._original_coords):
            idx = residue_number - 1
            
            perturbation = np.random.normal(0, 0.5, 3)
            mutant_coords[idx]['x'] += float(perturbation[0])
            mutant_coords[idx]['y'] += float(perturbation[1])
            mutant_coords[idx]['z'] += float(perturbation[2])
        
        return mutant_coords
    
    def _calculate_residue_changes(self, mutant_coords: List[Dict]) -> List[Dict]:
        changes = []
        
        for idx, (orig, mut) in enumerate(zip(self._original_coords, mutant_coords)):
            displacement = np.sqrt(
                (orig['x'] - mut['x'])**2 +
                (orig['y'] - mut['y'])**2 +
                (orig['z'] - mut['z'])**2
            )
            
            changes.append({
                'residue_number': idx + 1,
                'rmsd': float(displacement),
                'displacement': float(displacement),
                'secondary_structure_change': idx in [0, len(self._original_coords) - 1] and displacement > 1.0
            })
        
        return changes
    
    def _mutate_placeholder(self, residue_number: int, new_residue: str, chain: str) -> Dict:
        wild_type = self.get_residue_at_position(residue_number - 1)
        
        mutant_coords = self._generate_mutant_coords(residue_number, new_residue)
        
        return {
            'success': True,
            'wild_type': wild_type,
            'mutant': new_residue,
            'residue_number': residue_number,
            'ddg': self._calculate_ddg_estimate(wild_type, new_residue, residue_number),
            'stability_score': self._calculate_stability_score(wild_type, new_residue),
            'mutant_coords': mutant_coords,
            'residue_changes': self._calculate_residue_changes(mutant_coords),
            'method': 'empirical_estimate'
        }
    
    def generate_mutant_pdb(self, output_path: str, residue_number: int, new_residue: str) -> str:
        mutant_data = self.mutate_residue(residue_number, new_residue)
        
        with open(self.pdb_path, 'r') as f:
            lines = f.readlines()
        
        with open(output_path, 'w') as f:
            for line in lines:
                if line.startswith('ATOM'):
                    resid = int(line[22:26].strip())
                    if resid == residue_number:
                        new_line = line[:17] + f"{new_residue:3s}" + line[20:]
                        f.write(new_line)
                    else:
                        f.write(line)
                else:
                    f.write(line)
        
        return output_path
    
    def compare_structures(
        self,
        mutant_coords: List[Dict]
    ) -> Dict:
        displacements = []
        
        for orig, mut in zip(self._original_coords, mutant_coords):
            displacement = np.sqrt(
                (orig['x'] - mut['x'])**2 +
                (orig['y'] - mut['y'])**2 +
                (orig['z'] - mut['z'])**2
            )
            displacements.append(displacement)
        
        rmsd = np.sqrt(np.mean(np.square(displacements)))
        
        return {
            'overall_rmsd': float(rmsd),
            'max_displacement': float(np.max(displacements)),
            'mean_displacement': float(np.mean(displacements)),
            'per_residue_displacements': [float(d) for d in displacements]
        }


def get_amino_acid_options() -> List[Dict]:
    return [
        {'code': 'A', 'name': 'Alanine', 'three_letter': 'ALA'},
        {'code': 'R', 'name': 'Arginine', 'three_letter': 'ARG'},
        {'code': 'N', 'name': 'Asparagine', 'three_letter': 'ASN'},
        {'code': 'D', 'name': 'Aspartic Acid', 'three_letter': 'ASP'},
        {'code': 'C', 'name': 'Cysteine', 'three_letter': 'CYS'},
        {'code': 'Q', 'name': 'Glutamine', 'three_letter': 'GLN'},
        {'code': 'E', 'name': 'Glutamic Acid', 'three_letter': 'GLU'},
        {'code': 'G', 'name': 'Glycine', 'three_letter': 'GLY'},
        {'code': 'H', 'name': 'Histidine', 'three_letter': 'HIS'},
        {'code': 'I', 'name': 'Isoleucine', 'three_letter': 'ILE'},
        {'code': 'L', 'name': 'Leucine', 'three_letter': 'LEU'},
        {'code': 'K', 'name': 'Lysine', 'three_letter': 'LYS'},
        {'code': 'M', 'name': 'Methionine', 'three_letter': 'MET'},
        {'code': 'F', 'name': 'Phenylalanine', 'three_letter': 'PHE'},
        {'code': 'P', 'name': 'Proline', 'three_letter': 'PRO'},
        {'code': 'S', 'name': 'Serine', 'three_letter': 'SER'},
        {'code': 'T', 'name': 'Threonine', 'three_letter': 'THR'},
        {'code': 'W', 'name': 'Tryptophan', 'three_letter': 'TRP'},
        {'code': 'Y', 'name': 'Tyrosine', 'three_letter': 'TYR'},
        {'code': 'V', 'name': 'Valine', 'three_letter': 'VAL'}
    ]
