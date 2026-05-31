import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as NGL from 'ngl';
import axios from 'axios';

const MutationViewer = ({ 
  proteinId,
  pdbContent,
  onClose
}) => {
  const containerRef = useRef(null);
  const stageRef = useRef(null);
  const wtComponentRef = useRef(null);
  const mutComponentRef = useRef(null);
  
  const [aminoAcids, setAminoAcids] = useState([]);
  const [selectedResidue, setSelectedResidue] = useState(null);
  const [originalAA, setOriginalAA] = useState('');
  const [mutatedAA, setMutatedAA] = useState('ALA');
  const [chain, setChain] = useState('A');
  const [isRunning, setIsRunning] = useState(false);
  const [mutationAnalyses, setMutationAnalyses] = useState([]);
  const [selectedAnalysis, setSelectedAnalysis] = useState(null);
  const [comparisonData, setComparisonData] = useState(null);
  const [showComparison, setShowComparison] = useState(false);
  const [message, setMessage] = useState('');

  const aminoAcidMap = {
    'ALA': 'Alanine (A)',
    'ARG': 'Arginine (R)',
    'ASN': 'Asparagine (N)',
    'ASP': 'Aspartic acid (D)',
    'CYS': 'Cysteine (C)',
    'GLN': 'Glutamine (Q)',
    'GLU': 'Glutamic acid (E)',
    'GLY': 'Glycine (G)',
    'HIS': 'Histidine (H)',
    'ILE': 'Isoleucine (I)',
    'LEU': 'Leucine (L)',
    'LYS': 'Lysine (K)',
    'MET': 'Methionine (M)',
    'PHE': 'Phenylalanine (F)',
    'PRO': 'Proline (P)',
    'SER': 'Serine (S)',
    'THR': 'Threonine (T)',
    'TRP': 'Tryptophan (W)',
    'TYR': 'Tyrosine (Y)',
    'VAL': 'Valine (V)'
  };

  useEffect(() => {
    if (!containerRef.current) return;

    const stage = new NGL.Stage('mutation-ngl-stage', {
      backgroundColor: '#1a1a1a',
      cameraType: 'perspective'
    });
    stageRef.current = stage;

    const handleResize = () => stage.handleResize();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      stage.dispose();
    };
  }, []);

  useEffect(() => {
    if (!stageRef.current || !pdbContent) return;
    
    const stage = stageRef.current;
    
    if (wtComponentRef.current) {
      stage.removeComponent(wtComponentRef.current);
    }
    if (mutComponentRef.current) {
      stage.removeComponent(mutComponentRef.current);
    }

    const blob = new Blob([pdbContent], { type: 'text/plain' });
    stage.loadFile(blob, { ext: 'pdb' }).then((component) => {
      wtComponentRef.current = component;
      component.addRepresentation('cartoon', {
        colorScheme: 'residueIndex',
        opacity: 0.8
      });
      component.autoView();
      
      stage.signals.clicked.add((picker) => {
        if (picker && picker.atom) {
          const atom = picker.atom;
          setSelectedResidue({
            resno: atom.resno,
            resname: atom.resname,
            chain: atom.chainname
          });
          setOriginalAA(atom.resname);
          setChain(atom.chainname);
          highlightResidue(atom.resno, atom.chainname);
        }
      });
    });
  }, [pdbContent]);

  useEffect(() => {
    fetchAminoAcids();
    if (proteinId) {
      fetchMutationAnalyses();
    }
  }, [proteinId]);

  const fetchAminoAcids = async () => {
    try {
      const res = await axios.get('/api/mutation/amino-acids');
      setAminoAcids(res.data);
    } catch (error) {
      console.error('Error fetching amino acids:', error);
    }
  };

  const fetchMutationAnalyses = async () => {
    try {
      const res = await axios.get(`/api/mutation/protein/${proteinId}/analyses`);
      setMutationAnalyses(res.data);
    } catch (error) {
      console.error('Error fetching mutation analyses:', error);
    }
  };

  const highlightResidue = (resno, chainname) => {
    if (!wtComponentRef.current) return;
    
    const component = wtComponentRef.current;
    component.removeAllRepresentations();
    
    component.addRepresentation('cartoon', {
      colorScheme: 'residueIndex',
      opacity: 0.6
    });
    
    component.addRepresentation('ball+stick', {
      sele: `:${chainname} and ${resno}`,
      colorValue: '#ff4444',
      radiusScale: 0.5
    });
    
    component.addRepresentation('label', {
      sele: `:${chainname} and ${resno} and .CA`,
      color: '#ffffff',
      background: true,
      backgroundColor: '#ff4444',
      backgroundOpacity: 0.8,
      scale: 2.0
    });
  };

  const handleRunMutation = async () => {
    if (!selectedResidue) {
      setMessage('Please click on a residue in the viewer to select it');
      return;
    }

    setIsRunning(true);
    setMessage('Running mutation analysis...');

    try {
      const res = await axios.post('/api/mutation/run', {
        protein_id: proteinId,
        residue_number: selectedResidue.resno,
        original_amino_acid: originalAA,
        mutated_amino_acid: mutatedAA,
        chain: chain
      });

      setMessage(`Mutation completed! ΔΔG: ${res.data.ddg?.toFixed(2)} kcal/mol (${res.data.stability_change})`);
      await fetchMutationAnalyses();
      await loadMutationResult(res.data.mutation_analysis_id);
    } catch (error) {
      setMessage(`Error: ${error.response?.data?.detail || error.message}`);
    } finally {
      setIsRunning(false);
    }
  };

  const loadMutationResult = async (analysisId) => {
    try {
      const res = await axios.get(`/api/mutation/${analysisId}`);
      setSelectedAnalysis(res.data.mutation_analysis);
      
      const compareRes = await axios.post('/api/mutation/compare', null, {
        params: { mutation_analysis_id: analysisId }
      });
      setComparisonData(compareRes.data);
      
      displayComparison(compareRes.data);
    } catch (error) {
      console.error('Error loading mutation result:', error);
    }
  };

  const displayComparison = (data) => {
    if (!stageRef.current) return;
    
    const stage = stageRef.current;
    
    if (mutComponentRef.current) {
      stage.removeComponent(mutComponentRef.current);
      mutComponentRef.current = null;
    }

    if (!showComparison) {
      if (wtComponentRef.current) {
        wtComponentRef.current.removeAllRepresentations();
        wtComponentRef.current.addRepresentation('cartoon', {
          colorScheme: 'residueIndex',
          opacity: 0.8
        });
      }
      return;
    }

    const wtStructure = createStructureFromCoords(data.wt_coordinates, 'WT');
    const mutStructure = createStructureFromCoords(data.mut_coordinates, 'MUT');

    const wtComponent = stage.addComponentFromObject(wtStructure);
    const mutComponent = stage.addComponentFromObject(mutStructure);

    const rmsdPerResidue = data.rmsd_per_residue;
    const maxRmsd = Math.max(...rmsdPerResidue);

    wtComponent.addRepresentation('cartoon', {
      color: '#3498db',
      opacity: 0.6
    });

    const mutColorScheme = (atom) => {
      const resIdx = atom.resno - 1;
      const rmsd = rmsdPerResidue[resIdx] || 0;
      const normalized = Math.min(rmsd / maxRmsd, 1);
      
      if (normalized < 0.3) return '#2ecc71';
      if (normalized < 0.6) return '#f39c12';
      return '#e74c3c';
    };

    mutComponent.addRepresentation('cartoon', {
      colorScheme: 'uniform',
      colorValue: '#e74c3c',
      opacity: 0.6
    });

    data.significant_changes.forEach((change) => {
      mutComponent.addRepresentation('ball+stick', {
        sele: `${change.residue_index + 1}`,
        colorValue: '#ff0000',
        radiusScale: 0.4
      });
    });

    wtComponentRef.current = wtComponent;
    mutComponentRef.current = mutComponent;

    wtComponent.autoView();
  };

  const createStructureFromCoords = (coords, name) => {
    const structure = new NGL.Structure();
    structure.name = name;
    
    coords.forEach((coord, idx) => {
      structure.addAtom({
        atomname: `C${idx}`,
        resname: 'ALA',
        resno: Math.floor(idx / 10) + 1,
        x: coord[0],
        y: coord[1],
        z: coord[2],
        element: 'C'
      });
    });
    
    return structure;
  };

  const handleToggleComparison = () => {
    setShowComparison(!showComparison);
    if (comparisonData) {
      displayComparison(comparisonData);
    }
  };

  const getStabilityColor = (change) => {
    if (change === 'stabilizing') return '#27ae60';
    if (change === 'destabilizing') return '#e74c3c';
    return '#f39c12';
  };

  return (
    <div className="mutation-viewer">
      <div className="mutation-sidebar">
        <div className="sidebar-header">
          <h3>🧬 Mutation Analysis</h3>
          <button className="btn-close" onClick={onClose}>×</button>
        </div>

        <div className="sidebar-section">
          <h4>New Mutation</h4>
          
          <div style={{ 
            padding: '10px', 
            background: '#f8f9fa', 
            borderRadius: '4px',
            marginBottom: '15px'
          }}>
            <div style={{ fontSize: '0.85rem', color: '#666', marginBottom: '5px' }}>
              Click on a residue in the viewer to select it
            </div>
            {selectedResidue && (
              <div style={{ fontWeight: 'bold', color: '#2c3e50' }}>
                Selected: {selectedResidue.resname} {selectedResidue.resno} 
                (Chain {selectedResidue.chain})
              </div>
            )}
          </div>

          <div className="form-group">
            <label>Original Amino Acid:</label>
            <input
              type="text"
              value={originalAA}
              onChange={(e) => setOriginalAA(e.target.value.toUpperCase())}
              placeholder="e.g., ALA"
              disabled
            />
          </div>

          <div className="form-group">
            <label>Mutate To:</label>
            <select
              value={mutatedAA}
              onChange={(e) => setMutatedAA(e.target.value)}
            >
              {Object.entries(aminoAcidMap).map(([code, name]) => (
                <option key={code} value={code} disabled={code === originalAA}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label>Chain:</label>
            <input
              type="text"
              value={chain}
              onChange={(e) => setChain(e.target.value)}
              maxLength={1}
            />
          </div>

          <button 
            className="btn btn-primary"
            onClick={handleRunMutation}
            disabled={isRunning || !selectedResidue}
            style={{ width: '100%' }}
          >
            {isRunning ? 'Running...' : 'Run Mutation Analysis'}
          </button>
        </div>

        {message && (
          <div className="message-box" style={{ 
            padding: '10px', 
            background: '#e8f4fd', 
            borderRadius: '4px',
            marginBottom: '15px',
            fontSize: '0.9rem'
          }}>
            {message}
          </div>
        )}

        <div className="sidebar-section">
          <h4>Previous Analyses ({mutationAnalyses.length})</h4>
          <div className="analyses-list">
            {mutationAnalyses.map((analysis) => (
              <div 
                key={analysis.id}
                className={`analysis-item ${selectedAnalysis?.id === analysis.id ? 'active' : ''}`}
                onClick={() => loadMutationResult(analysis.id)}
                style={{
                  padding: '8px',
                  border: '1px solid #ddd',
                  borderRadius: '4px',
                  marginBottom: '8px',
                  cursor: 'pointer',
                  background: selectedAnalysis?.id === analysis.id ? '#e8f4fd' : 'white'
                }}
              >
                <div style={{ fontWeight: 'bold' }}>{analysis.mutation}</div>
                <div style={{ fontSize: '0.85rem', color: '#666' }}>
                  Status: {analysis.status}
                </div>
                {analysis.ddg !== null && (
                  <div style={{ 
                    fontSize: '0.85rem', 
                    color: getStabilityColor(analysis.stability_change)
                  }}>
                    ΔΔG: {analysis.ddg.toFixed(2)} kcal/mol ({analysis.stability_change})
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {selectedAnalysis && (
          <div className="sidebar-section">
            <h4>Comparison View</h4>
            <button
              className="btn btn-secondary"
              onClick={handleToggleComparison}
              style={{ width: '100%', marginBottom: '10px' }}
            >
              {showComparison ? 'Hide Comparison' : 'Show Structure Comparison'}
            </button>
            
            {comparisonData && showComparison && (
              <div>
                <div style={{ fontSize: '0.9rem', marginBottom: '10px' }}>
                  <strong>Overall RMSD:</strong> {comparisonData.overall_rmsd.toFixed(3)} Å
                </div>
                <div style={{ fontSize: '0.9rem' }}>
                  <strong>Significant changes ({comparisonData.significant_changes.length}):</strong>
                </div>
                <div style={{ 
                  maxHeight: '150px', 
                  overflowY: 'auto',
                  fontSize: '0.8rem'
                }}>
                  {comparisonData.significant_changes.map((change, idx) => (
                    <div key={idx} style={{ 
                      padding: '4px', 
                      borderBottom: '1px solid #eee' 
                    }}>
                      Residue {change.residue_index + 1}: {change.rmsd.toFixed(3)} Å
                    </div>
                  ))}
                </div>
                
                <div style={{ marginTop: '15px' }}>
                  <div style={{ fontSize: '0.85rem', marginBottom: '5px' }}>
                    <strong>Legend:</strong>
                  </div>
                  <div style={{ display: 'flex', gap: '10px', fontSize: '0.8rem' }}>
                    <span style={{ color: '#3498db' }}>● Wild Type</span>
                    <span style={{ color: '#e74c3c' }}>● Mutant</span>
                  </div>
                  <div style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between',
                    marginTop: '5px',
                    fontSize: '0.75rem'
                  }}>
                    <span style={{ color: '#2ecc71' }}>Low RMSD</span>
                    <span style={{ color: '#f39c12' }}>Medium</span>
                    <span style={{ color: '#e74c3c' }}>High RMSD</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mutation-viewport">
        <div id="mutation-ngl-stage" ref={containerRef} style={{ width: '100%', height: '100%' }} />
      </div>
    </div>
  );
};

export default MutationViewer;
