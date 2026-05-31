import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import NGLViewer from '../components/NGLViewer';
import TrajectoryPlayer from '../components/TrajectoryPlayer';
import useTrajectoryCache from '../hooks/useTrajectoryCache';
import {
  RMSDChart,
  RMSFChart,
  SecondaryStructureChart,
  RadiusOfGyrationChart,
  PCAProjectionChart,
  FESPlot,
  ContactMapPlot
} from '../components/AnalysisCharts';

const Analysis = () => {
  const { trajectoryId } = useParams();
  const navigate = useNavigate();
  const [trajectory, setTrajectory] = useState(null);
  const [protein, setProtein] = useState(null);
  const [pdbContent, setPdbContent] = useState(null);
  const [representation, setRepresentation] = useState('cartoon');
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeTab, setActiveTab] = useState('structure');
  const [keyframes, setKeyframes] = useState([]);
  const [showKeyframeModal, setShowKeyframeModal] = useState(false);
  const [keyframeData, setKeyframeData] = useState({
    label: '',
    description: '',
    annotationType: 'generic'
  });

  const [rmsdData, setRmsdData] = useState(null);
  const [rmsfData, setRmsfData] = useState(null);
  const [dsspData, setDsspData] = useState(null);
  const [rgData, setRgData] = useState(null);
  const [pcaData, setPcaData] = useState(null);
  const [fesData, setFesData] = useState(null);
  const [contactMapData, setContactMapData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState({
    rmsd: false,
    rmsf: false,
    dssp: false,
    rg: false,
    pca: false,
    fes: false,
    contactMap: false
  });

  const stageRef = useRef(null);
  const currentFrameCoordsRef = useRef(null);

  const trajCache = useTrajectoryCache(
    trajectoryId, 
    trajectory?.num_frames || 0
  );

  const representations = [
    { value: 'cartoon', label: 'Cartoon' },
    { value: 'ball-and-stick', label: 'Ball & Stick' },
    { value: 'surface', label: 'Surface' },
    { value: 'backbone', label: 'Backbone' }
  ];

  useEffect(() => {
    const fetchData = async () => {
      try {
        const trajRes = await axios.get(`/api/trajectories/${trajectoryId}`);
        setTrajectory(trajRes.data);

        const proteinRes = await axios.get(`/api/proteins/${trajRes.data.protein_id}`);
        setProtein(proteinRes.data);

        const pdbRes = await axios.get(`/api/proteins/${trajRes.data.protein_id}/pdb`);
        setPdbContent(pdbRes.data.pdb_content);

        const keyframesRes = await axios.get(`/api/trajectories/${trajectoryId}/keyframes`);
        setKeyframes(keyframesRes.data);
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [trajectoryId]);

  const runAnalysis = async (type) => {
    setAnalyzing((prev) => ({ ...prev, [type]: true }));
    try {
      let response;
      switch (type) {
        case 'rmsd':
          response = await axios.get(`/api/analysis/rmsd/${trajectoryId}`);
          setRmsdData(response.data);
          break;
        case 'rmsf':
          response = await axios.get(`/api/analysis/rmsf/${trajectoryId}`);
          setRmsfData(response.data);
          break;
        case 'dssp':
          response = await axios.get(`/api/analysis/dssp/${trajectoryId}`);
          setDsspData(response.data);
          break;
        case 'rg':
          response = await axios.get(`/api/analysis/rg/${trajectoryId}`);
          setRgData(response.data);
          break;
        case 'pca':
          response = await axios.get(`/api/analysis/pca/${trajectoryId}`);
          setPcaData(response.data);
          break;
        case 'fes':
          response = await axios.get(`/api/analysis/fes/${trajectoryId}`);
          setFesData(response.data);
          break;
        case 'contactMap':
          response = await axios.get(`/api/analysis/contact-map/${trajectoryId}?frame=${currentFrame}`);
          setContactMapData(response.data);
          break;
        default:
          break;
      }
    } catch (error) {
      console.error(`Error running ${type} analysis:`, error);
      alert(`${type.toUpperCase()} analysis failed. Make sure C++ service is running.`);
    } finally {
      setAnalyzing((prev) => ({ ...prev, [type]: false }));
    }
  };

  const handleAddKeyframe = useCallback((frame) => {
    setCurrentFrame(frame);
    setShowKeyframeModal(true);
  }, []);

  const saveKeyframe = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`/api/trajectories/${trajectoryId}/keyframes`, {
        frame_number: currentFrame,
        label: keyframeData.label,
        description: keyframeData.description,
        annotation_type: keyframeData.annotationType
      });
      
      const response = await axios.get(`/api/trajectories/${trajectoryId}/keyframes`);
      setKeyframes(response.data);
      
      setShowKeyframeModal(false);
      setKeyframeData({ label: '', description: '', annotationType: 'generic' });
    } catch (error) {
      console.error('Error saving keyframe:', error);
    }
  };

  const downloadSlice = () => {
    const start = prompt('Enter start frame:', '0');
    const end = prompt('Enter end frame:', String(trajectory?.num_frames - 1 || 100));
    if (start !== null && end !== null) {
      window.open(`/api/trajectories/${trajectoryId}/slice?start_frame=${start}&end_frame=${end}`);
    }
  };

  useEffect(() => {
    if (!trajectory || trajectory.num_frames === 0) return;
    
    const loadInitialWindow = async () => {
      await trajCache.ensureWindow(currentFrame);
      updateNGLCoordinates(currentFrame);
    };
    
    loadInitialWindow();
  }, [trajectory]);

  useEffect(() => {
    if (!trajectory || trajectory.num_frames === 0) return;
    
    const prefetchNext = async () => {
      await trajCache.ensureWindow(currentFrame);
      updateNGLCoordinates(currentFrame);
    };
    
    prefetchNext();
  }, [currentFrame, trajectory]);

  const updateNGLCoordinates = useCallback((frame) => {
    if (!stageRef.current) return;
    
    const coords = trajCache.getFrameCoordinates(frame);
    if (coords && coords.length > 0) {
      currentFrameCoordsRef.current = coords;
      
      const structure = stageRef.current.compList[0]?.structure;
      if (structure) {
        const positionArray = new Float32Array(coords.length * 3);
        for (let i = 0; i < coords.length; i++) {
          positionArray[i * 3] = coords[i][0];
          positionArray[i * 3 + 1] = coords[i][1];
          positionArray[i * 3 + 2] = coords[i][2];
        }
        structure.updateCoordinates(positionArray);
        stageRef.current.viewer.requestRender();
      }
    }
  }, [trajCache]);

  const handleStageReady = useCallback((stage) => {
    stageRef.current = stage;
  }, []);

  const updateFrame = useCallback((newFrame) => {
    if (typeof newFrame === 'function') {
      setCurrentFrame(newFrame);
    } else {
      setCurrentFrame(newFrame);
    }
  }, []);

  const getTrajectoryFramesForNGL = useCallback(() => {
    if (!trajectory) return null;
    
    const { frames, coordinates } = trajCache.getCachedWindowAround(currentFrame);
    if (coordinates.length === 0) return null;
    
    return {
      frames,
      coordinates,
      localFrameIndex: frames.indexOf(currentFrame)
    };
  }, [currentFrame, trajectory, trajCache]);

  const currentTrajectoryFrames = getTrajectoryFramesForNGL();

  if (loading) {
    return <div>Loading...</div>;
  }

  if (!trajectory) {
    return <div>Trajectory not found</div>;
  }

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <button 
            className="btn btn-secondary" 
            style={{ marginRight: '15px' }}
            onClick={() => navigate('/trajectories')}
          >
            ← Back
          </button>
          <h1 style={{ display: 'inline' }}>
            {protein?.name}: {trajectory.name}
          </h1>
        </div>
        <button className="btn btn-secondary" onClick={downloadSlice}>
          ⬇ Download Slice
        </button>
      </div>

      <TrajectoryPlayer
        numFrames={trajectory.num_frames}
        currentFrame={currentFrame}
        onFrameChange={updateFrame}
        keyframes={keyframes}
        onAddKeyframe={handleAddKeyframe}
        isPlaying={isPlaying}
        setIsPlaying={setIsPlaying}
      />

      <div className="tab-container">
        <div className="tab-buttons">
          <button
            className={`tab-button ${activeTab === 'structure' ? 'active' : ''}`}
            onClick={() => setActiveTab('structure')}
          >
            Structure View
          </button>
          <button
            className={`tab-button ${activeTab === 'analysis' ? 'active' : ''}`}
            onClick={() => setActiveTab('analysis')}
          >
            Analysis
          </button>
          <button
            className={`tab-button ${activeTab === 'advanced' ? 'active' : ''}`}
            onClick={() => setActiveTab('advanced')}
          >
            Advanced (C++)
          </button>
        </div>

        {activeTab === 'structure' && (
          <div className="tab-content">
            <div className="controls">
              <label style={{ alignSelf: 'center', color: '#34495e' }}>Representation:</label>
              <select
                value={representation}
                onChange={(e) => setRepresentation(e.target.value)}
              >
                {representations.map((rep) => (
                  <option key={rep.value} value={rep.value}>
                    {rep.label}
                  </option>
                ))}
              </select>
              
              <div style={{ marginLeft: '20px', display: 'flex', alignItems: 'center', gap: '15px' }}>
                {trajCache.isLoading && (
                  <div style={{ color: '#3498db', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <div className="spinner" style={{
                      width: '16px',
                      height: '16px',
                      border: '2px solid #f3f3f3',
                      borderTop: '2px solid #3498db',
                      borderRadius: '50%',
                      animation: 'spin 1s linear infinite'
                    }} />
                    <span>Loading frames...</span>
                  </div>
                )}
                {trajectory && (
                  <div style={{ color: '#7f8c8d', fontSize: '0.9rem' }}>
                    Cached: {trajCache.cacheSize} / {trajectory.num_frames} frames
                    ({((trajCache.cacheSize / trajectory.num_frames) * 100).toFixed(1)}%)
                  </div>
                )}
                {!trajCache.isFrameCached(currentFrame) && (
                  <div style={{ color: '#e74c3c', fontSize: '0.9rem' }}>
                    Frame {currentFrame} loading...
                  </div>
                )}
              </div>
            </div>
            
            <NGLViewer 
              pdbContent={pdbContent} 
              representation={representation}
              trajectoryFrames={currentTrajectoryFrames}
              currentFrame={currentTrajectoryFrames?.localFrameIndex || 0}
              onStageReady={handleStageReady}
            />
            
            <div className="card" style={{ marginTop: '20px' }}>
              <h3>Memory Usage Info</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '15px' }}>
                <div>
                  <strong>Window Size:</strong> ±{trajCache.WINDOW_SIZE} frames
                </div>
                <div>
                  <strong>Chunk Size:</strong> {trajCache.CHUNK_SIZE} frames
                </div>
                <div>
                  <strong>Cached Frames:</strong> {trajCache.cacheSize}
                </div>
                <div>
                  <strong>Est. Memory:</strong> {(trajCache.cacheSize * trajectory?.num_residues * 3 * 4 / 1024 / 1024).toFixed(2)} MB
                </div>
              </div>
              <p style={{ color: '#7f8c8d', marginTop: '10px', fontSize: '0.85rem' }}>
                Only frames within ±{trajCache.WINDOW_SIZE} of the current position are kept in memory.
                Frames are loaded in chunks of {trajCache.CHUNK_SIZE} and old chunks are automatically evicted.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'analysis' && (
          <div className="tab-content">
            <div className="controls" style={{ marginBottom: '20px' }}>
              <button 
                className="btn btn-primary"
                onClick={() => runAnalysis('rmsd')}
                disabled={analyzing.rmsd}
              >
                {analyzing.rmsd ? 'Calculating...' : 'Compute RMSD'}
              </button>
              <button 
                className="btn btn-primary"
                onClick={() => runAnalysis('rmsf')}
                disabled={analyzing.rmsf}
              >
                {analyzing.rmsf ? 'Calculating...' : 'Compute RMSF'}
              </button>
              <button 
                className="btn btn-primary"
                onClick={() => runAnalysis('dssp')}
                disabled={analyzing.dssp}
              >
                {analyzing.dssp ? 'Calculating...' : 'Compute DSSP'}
              </button>
              <button 
                className="btn btn-primary"
                onClick={() => runAnalysis('rg')}
                disabled={analyzing.rg}
              >
                {analyzing.rg ? 'Calculating...' : 'Compute Rg'}
              </button>
            </div>

            <div className="analysis-grid">
              {rmsdData && <RMSDChart data={rmsdData} />}
              {rmsfData && <RMSFChart data={rmsfData} />}
              {dsspData && <SecondaryStructureChart data={dsspData} />}
              {rgData && <RadiusOfGyrationChart data={rgData} />}
            </div>
          </div>
        )}

        {activeTab === 'advanced' && (
          <div className="tab-content">
            <div className="controls" style={{ marginBottom: '20px' }}>
              <button 
                className="btn btn-success"
                onClick={() => runAnalysis('pca')}
                disabled={analyzing.pca}
              >
                {analyzing.pca ? 'Calculating...' : 'Compute PCA'}
              </button>
              <button 
                className="btn btn-success"
                onClick={() => runAnalysis('fes')}
                disabled={analyzing.fes}
              >
                {analyzing.fes ? 'Calculating...' : 'Compute FES'}
              </button>
              <button 
                className="btn btn-success"
                onClick={() => runAnalysis('contactMap')}
                disabled={analyzing.contactMap}
              >
                {analyzing.contactMap ? 'Calculating...' : 'Contact Map'}
              </button>
            </div>

            <div className="analysis-grid">
              {pcaData && <PCAProjectionChart data={pcaData} />}
              {fesData && <FESPlot data={fesData} />}
              {contactMapData && <ContactMapPlot data={contactMapData} />}
            </div>
          </div>
        )}
      </div>

      {keyframes.length > 0 && (
        <div className="card" style={{ marginTop: '20px' }}>
          <h3>Keyframe Annotations ({keyframes.length})</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            {keyframes.map((kf) => (
              <div
                key={kf.id}
                style={{
                  padding: '10px 15px',
                  backgroundColor: '#f8f9fa',
                  borderRadius: '4px',
                  borderLeft: '3px solid #e74c3c',
                  cursor: 'pointer'
                }}
                onClick={() => {
                  setCurrentFrame(kf.frame_number);
                  setIsPlaying(false);
                }}
              >
                <strong>Frame {kf.frame_number}:</strong> {kf.label}
              </div>
            ))}
          </div>
        </div>
      )}

      {showKeyframeModal && (
        <div className="modal">
          <div className="modal-content">
            <div className="modal-header">
              <h3>Add Keyframe Annotation</h3>
              <button className="close-btn" onClick={() => setShowKeyframeModal(false)}>
                ×
              </button>
            </div>
            <form onSubmit={saveKeyframe}>
              <div style={{ marginBottom: '15px', color: '#7f8c8d' }}>
                Frame: {currentFrame}
              </div>
              <div className="form-group">
                <label>Label *</label>
                <input
                  type="text"
                  value={keyframeData.label}
                  onChange={(e) => setKeyframeData({ ...keyframeData, label: e.target.value })}
                  placeholder="e.g., Folded state"
                  required
                />
              </div>
              <div className="form-group">
                <label>Annotation Type</label>
                <select
                  value={keyframeData.annotationType}
                  onChange={(e) => setKeyframeData({ ...keyframeData, annotationType: e.target.value })}
                >
                  <option value="generic">Generic</option>
                  <option value="unfolded">Unfolded State</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="folded">Folded State</option>
                  <option value="transition">Transition State</option>
                </select>
              </div>
              <div className="form-group">
                <label>Description</label>
                <textarea
                  rows="3"
                  value={keyframeData.description}
                  onChange={(e) => setKeyframeData({ ...keyframeData, description: e.target.value })}
                />
              </div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                <button type="submit" className="btn btn-primary">
                  Save
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowKeyframeModal(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Analysis;
