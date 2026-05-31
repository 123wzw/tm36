import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as NGL from 'ngl';
import axios from 'axios';

const DockingViewer = ({ 
  proteinId,
  pdbContent,
  onClose
}) => {
  const containerRef = useRef(null);
  const stageRef = useRef(null);
  const proteinComponentRef = useRef(null);
  const poseComponentsRef = useRef([]);
  const heatmapComponentRef = useRef(null);
  
  const [ligandSmiles, setLigandSmiles] = useState('');
  const [centerX, setCenterX] = useState(0);
  const [centerY, setCenterY] = useState(0);
  const [centerZ, setCenterZ] = useState(0);
  const [boxSize, setBoxSize] = useState(20);
  const [exhaustiveness, setExhaustiveness] = useState(8);
  const [numModes, setNumModes] = useState(9);
  const [isRunning, setIsRunning] = useState(false);
  const [dockingRuns, setDockingRuns] = useState([]);
  const [selectedRun, setSelectedRun] = useState(null);
  const [poses, setPoses] = useState([]);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [selectedPoseIndex, setSelectedPoseIndex] = useState(-1);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!containerRef.current) return;

    const stage = new NGL.Stage('docking-ngl-stage', {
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
    
    if (proteinComponentRef.current) {
      stage.removeComponent(proteinComponentRef.current);
    }
    
    poseComponentsRef.current.forEach(c => stage.removeComponent(c));
    poseComponentsRef.current = [];
    
    if (heatmapComponentRef.current) {
      stage.removeComponent(heatmapComponentRef.current);
      heatmapComponentRef.current = null;
    }

    const blob = new Blob([pdbContent], { type: 'text/plain' });
    stage.loadFile(blob, { ext: 'pdb' }).then((component) => {
      proteinComponentRef.current = component;
      component.addRepresentation('cartoon', {
        colorScheme: 'residueIndex',
        opacity: 0.7
      });
      component.addRepresentation('surface', {
        colorScheme: 'residueIndex',
        opacity: 0.3
      });
      component.autoView();
    });
  }, [pdbContent]);

  useEffect(() => {
    if (!proteinId) return;
    fetchDockingRuns();
  }, [proteinId]);

  const fetchDockingRuns = async () => {
    try {
      const res = await axios.get(`/api/docking/protein/${proteinId}/runs`);
      setDockingRuns(res.data);
    } catch (error) {
      console.error('Error fetching docking runs:', error);
    }
  };

  const handleRunDocking = async () => {
    if (!ligandSmiles) {
      setMessage('Please enter ligand SMILES');
      return;
    }

    setIsRunning(true);
    setMessage('Running docking...');

    try {
      const res = await axios.post('/api/docking/run', {
        protein_id: proteinId,
        ligand_smiles: ligandSmiles,
        center_x: centerX,
        center_y: centerY,
        center_z: centerZ,
        size_x: boxSize,
        size_y: boxSize,
        size_z: boxSize,
        exhaustiveness,
        num_modes: numModes
      });

      setMessage(`Docking completed! Best affinity: ${res.data.best_affinity?.toFixed(2)} kcal/mol`);
      await fetchDockingRuns();
      await loadDockingResult(res.data.docking_run_id);
    } catch (error) {
      setMessage(`Error: ${error.response?.data?.detail || error.message}`);
    } finally {
      setIsRunning(false);
    }
  };

  const loadDockingResult = async (runId) => {
    try {
      const res = await axios.get(`/api/docking/${runId}`);
      setSelectedRun(res.data.docking_run);
      setPoses(res.data.poses);
      displayPoses(res.data.poses);
    } catch (error) {
      console.error('Error loading docking result:', error);
    }
  };

  const displayPoses = (posesList) => {
    if (!stageRef.current) return;
    
    const stage = stageRef.current;
    poseComponentsRef.current.forEach(c => stage.removeComponent(c));
    poseComponentsRef.current = [];

    const colors = ['#ff4444', '#ff8800', '#ffcc00', '#88ff00', '#00ff88', 
                    '#00ffff', '#0088ff', '#4400ff', '#8800ff', '#ff00ff'];

    posesList.forEach((pose, idx) => {
      const coords = pose.coordinates;
      const structure = new NGL.Structure();
      
      coords.forEach((atomCoord, atomIdx) => {
        structure.addAtom({
          atomname: `C${atomIdx}`,
          resname: 'LIG',
          resno: 1,
          x: atomCoord[0],
          y: atomCoord[1],
          z: atomCoord[2],
          element: 'C'
        });
      });

      const component = stage.addComponentFromObject(structure);
      component.addRepresentation('ball+stick', {
        colorValue: colors[idx % colors.length],
        opacity: selectedPoseIndex === -1 || selectedPoseIndex === idx ? 1.0 : 0.2,
        radiusScale: 0.3
      });
      
      poseComponentsRef.current.push(component);
    });

    if (proteinComponentRef.current) {
      proteinComponentRef.current.autoView();
    }
  };

  const handleToggleHeatmap = async () => {
    if (!selectedRun) {
      setMessage('Please select a docking run first');
      return;
    }

    if (showHeatmap) {
      if (heatmapComponentRef.current) {
        stageRef.current.removeComponent(heatmapComponentRef.current);
        heatmapComponentRef.current = null;
      }
      setShowHeatmap(false);
      return;
    }

    try {
      setMessage('Generating heatmap...');
      const res = await axios.post('/api/docking/heatmap', {
        docking_run_id: selectedRun.id,
        resolution: 30,
        bandwidth: 2.0
      });

      const { grid_dimensions, origin, spacing, values, min_value, max_value } = res.data;
      
      const volume = new NGL.Volume({
        data: new Float32Array(values),
        header: {
          nx: grid_dimensions[0],
          ny: grid_dimensions[1],
          nz: grid_dimensions[2],
          x: origin[0],
          y: origin[1],
          z: origin[2],
          dx: spacing[0],
          dy: spacing[1],
          dz: spacing[2]
        }
      });

      const component = stageRef.current.addComponentFromObject(volume);
      component.addRepresentation('surface', {
        isolevelType: 'value',
        isolevel: (max_value - min_value) * 0.3 + min_value,
        colorScheme: 'value',
        colorDomain: [min_value, max_value],
        colorScale: 'rainbow',
        opacity: 0.5
      });

      heatmapComponentRef.current = component;
      setShowHeatmap(true);
      setMessage('Heatmap generated');
    } catch (error) {
      setMessage(`Error generating heatmap: ${error.message}`);
    }
  };

  const handlePoseHover = (idx) => {
    setSelectedPoseIndex(idx);
    poseComponentsRef.current.forEach((comp, i) => {
      comp.removeAllRepresentations();
      const colors = ['#ff4444', '#ff8800', '#ffcc00', '#88ff00', '#00ff88', 
                      '#00ffff', '#0088ff', '#4400ff', '#8800ff', '#ff00ff'];
      comp.addRepresentation('ball+stick', {
        colorValue: colors[i % colors.length],
        opacity: idx === -1 || i === idx ? 1.0 : 0.2,
        radiusScale: i === idx ? 0.4 : 0.3
      });
    });
  };

  return (
    <div className="docking-viewer">
      <div className="docking-sidebar">
        <div className="sidebar-header">
          <h3>💊 Molecular Docking</h3>
          <button className="btn-close" onClick={onClose}>×</button>
        </div>

        <div className="sidebar-section">
          <h4>New Docking Run</h4>
          
          <div className="form-group">
            <label>Ligand SMILES:</label>
            <textarea
              value={ligandSmiles}
              onChange={(e) => setLigandSmiles(e.target.value)}
              placeholder="e.g., CCO for ethanol"
              rows={2}
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Center X:</label>
              <input
                type="number"
                value={centerX}
                onChange={(e) => setCenterX(parseFloat(e.target.value) || 0)}
                step="0.1"
              />
            </div>
            <div className="form-group">
              <label>Center Y:</label>
              <input
                type="number"
                value={centerY}
                onChange={(e) => setCenterY(parseFloat(e.target.value) || 0)}
                step="0.1"
              />
            </div>
            <div className="form-group">
              <label>Center Z:</label>
              <input
                type="number"
                value={centerZ}
                onChange={(e) => setCenterZ(parseFloat(e.target.value) || 0)}
                step="0.1"
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Box Size (Å):</label>
              <input
                type="number"
                value={boxSize}
                onChange={(e) => setBoxSize(parseFloat(e.target.value) || 20)}
                min="5"
                max="100"
              />
            </div>
            <div className="form-group">
              <label>Exhaustiveness:</label>
              <input
                type="number"
                value={exhaustiveness}
                onChange={(e) => setExhaustiveness(parseInt(e.target.value) || 8)}
                min="1"
                max="32"
              />
            </div>
            <div className="form-group">
              <label>Num Modes:</label>
              <input
                type="number"
                value={numModes}
                onChange={(e) => setNumModes(parseInt(e.target.value) || 9)}
                min="1"
                max="20"
              />
            </div>
          </div>

          <button 
            className="btn btn-primary"
            onClick={handleRunDocking}
            disabled={isRunning}
            style={{ width: '100%' }}
          >
            {isRunning ? 'Running...' : 'Run Docking'}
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
          <h4>Previous Runs ({dockingRuns.length})</h4>
          <div className="docking-runs-list">
            {dockingRuns.map((run) => (
              <div 
                key={run.id}
                className={`docking-run-item ${selectedRun?.id === run.id ? 'active' : ''}`}
                onClick={() => loadDockingResult(run.id)}
                style={{
                  padding: '8px',
                  border: '1px solid #ddd',
                  borderRadius: '4px',
                  marginBottom: '8px',
                  cursor: 'pointer',
                  background: selectedRun?.id === run.id ? '#e8f4fd' : 'white'
                }}
              >
                <div style={{ fontWeight: 'bold' }}>Run #{run.id}</div>
                <div style={{ fontSize: '0.85rem', color: '#666' }}>
                  Status: {run.status}
                </div>
                {run.best_affinity && (
                  <div style={{ fontSize: '0.85rem', color: '#27ae60' }}>
                    Best: {run.best_affinity.toFixed(2)} kcal/mol
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {poses.length > 0 && (
          <div className="sidebar-section">
            <h4>Docking Poses ({poses.length})</h4>
            <button
              className="btn btn-secondary"
              onClick={handleToggleHeatmap}
              style={{ width: '100%', marginBottom: '10px' }}
            >
              {showHeatmap ? 'Hide Heatmap' : 'Show Affinity Heatmap'}
            </button>
            
            <div className="poses-list">
              {poses.map((pose, idx) => (
                <div 
                  key={idx}
                  className={`pose-item ${selectedPoseIndex === idx ? 'active' : ''}`}
                  onMouseEnter={() => handlePoseHover(idx)}
                  onMouseLeave={() => handlePoseHover(-1)}
                  style={{
                    padding: '6px',
                    border: '1px solid #ddd',
                    borderRadius: '4px',
                    marginBottom: '4px',
                    cursor: 'pointer',
                    background: selectedPoseIndex === idx ? '#fff3cd' : 'white'
                  }}
                >
                  <span style={{ fontWeight: 'bold' }}>Pose {idx + 1}</span>
                  <span style={{ float: 'right', color: '#3498db' }}>
                    {pose.affinity.toFixed(2)} kcal/mol
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="docking-viewport">
        <div id="docking-ngl-stage" ref={containerRef} style={{ width: '100%', height: '100%' }} />
      </div>
    </div>
  );
};

export default DockingViewer;
