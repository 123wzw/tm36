import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

const Trajectories = () => {
  const [trajectories, setTrajectories] = useState([]);
  const [proteins, setProteins] = useState([]);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadData, setUploadData] = useState({
    proteinId: '',
    name: '',
    dt: 1.0,
    temperature: 300,
    forceField: '',
    topologyFile: null,
    trajectoryFile: null
  });
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetchTrajectories();
    fetchProteins();
  }, []);

  const fetchTrajectories = async () => {
    try {
      const response = await axios.get('/api/trajectories');
      setTrajectories(response.data);
    } catch (error) {
      console.error('Error fetching trajectories:', error);
    }
  };

  const fetchProteins = async () => {
    try {
      const response = await axios.get('/api/proteins');
      setProteins(response.data);
    } catch (error) {
      console.error('Error fetching proteins:', error);
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    
    if (!uploadData.topologyFile || !uploadData.trajectoryFile || !uploadData.proteinId) {
      alert('Please fill in all required fields');
      return;
    }

    const formData = new FormData();
    formData.append('protein_id', uploadData.proteinId);
    formData.append('name', uploadData.name);
    formData.append('dt', uploadData.dt);
    formData.append('temperature', uploadData.temperature);
    formData.append('force_field', uploadData.forceField);
    formData.append('topology_file', uploadData.topologyFile);
    formData.append('trajectory_file', uploadData.trajectoryFile);

    setLoading(true);
    try {
      await axios.post('/api/trajectories', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
      setShowUploadModal(false);
      setUploadData({
        proteinId: '',
        name: '',
        dt: 1.0,
        temperature: 300,
        forceField: '',
        topologyFile: null,
        trajectoryFile: null
      });
      fetchTrajectories();
    } catch (error) {
      console.error('Upload error:', error);
      alert('Upload failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this trajectory?')) {
      try {
        await axios.delete(`/api/trajectories/${id}`);
        fetchTrajectories();
      } catch (error) {
        console.error('Delete error:', error);
      }
    }
  };

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>Trajectories</h1>
        <button className="btn btn-primary" onClick={() => setShowUploadModal(true)}>
          + Upload Trajectory
        </button>
      </div>

      {trajectories.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '60px 20px' }}>
          <div style={{ fontSize: '4rem', marginBottom: '20px' }}>📊</div>
          <h3 style={{ marginBottom: '10px' }}>No trajectories yet</h3>
          <p style={{ color: '#7f8c8d', marginBottom: '20px' }}>
            Upload topology (PDB) and trajectory (XTC) files
          </p>
          <button className="btn btn-primary" onClick={() => setShowUploadModal(true)}>
            Upload Your First Trajectory
          </button>
        </div>
      ) : (
        <div className="grid">
          {trajectories.map((traj) => (
            <div key={traj.id} className="protein-card">
              <h4>{traj.name}</h4>
              <p>Frames: {traj.num_frames}</p>
              <p>dt: {traj.dt} ps</p>
              {traj.temperature && <p>Temperature: {traj.temperature} K</p>}
              <div style={{ display: 'flex', gap: '10px', marginTop: '15px' }}>
                <button 
                  className="btn btn-primary" 
                  style={{ flex: 1, fontSize: '0.85rem' }}
                  onClick={() => navigate(`/analysis/${traj.id}`)}
                >
                  Analyze
                </button>
                <button 
                  className="btn btn-danger" 
                  style={{ fontSize: '0.85rem' }}
                  onClick={() => handleDelete(traj.id)}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showUploadModal && (
        <div className="modal">
          <div className="modal-content">
            <div className="modal-header">
              <h3>Upload Trajectory</h3>
              <button className="close-btn" onClick={() => setShowUploadModal(false)}>
                ×
              </button>
            </div>
            <form onSubmit={handleUpload}>
              <div className="form-group">
                <label>Protein *</label>
                <select
                  value={uploadData.proteinId}
                  onChange={(e) => setUploadData({ ...uploadData, proteinId: e.target.value })}
                  required
                >
                  <option value="">Select protein...</option>
                  {proteins.map((protein) => (
                    <option key={protein.id} value={protein.id}>
                      {protein.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Trajectory Name *</label>
                <input
                  type="text"
                  value={uploadData.name}
                  onChange={(e) => setUploadData({ ...uploadData, name: e.target.value })}
                  required
                />
              </div>
              <div className="two-columns">
                <div className="form-group">
                  <label>Time Step (ps)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={uploadData.dt}
                    onChange={(e) => setUploadData({ ...uploadData, dt: parseFloat(e.target.value) })}
                  />
                </div>
                <div className="form-group">
                  <label>Temperature (K)</label>
                  <input
                    type="number"
                    value={uploadData.temperature}
                    onChange={(e) => setUploadData({ ...uploadData, temperature: parseFloat(e.target.value) })}
                  />
                </div>
              </div>
              <div className="form-group">
                <label>Force Field</label>
                <input
                  type="text"
                  value={uploadData.forceField}
                  onChange={(e) => setUploadData({ ...uploadData, forceField: e.target.value })}
                  placeholder="e.g., AMBER ff14SB"
                />
              </div>
              <div className="form-group">
                <label>Topology File (PDB) *</label>
                <input
                  type="file"
                  accept=".pdb"
                  onChange={(e) => setUploadData({ ...uploadData, topologyFile: e.target.files[0] })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Trajectory File (XTC) *</label>
                <input
                  type="file"
                  accept=".xtc"
                  onChange={(e) => setUploadData({ ...uploadData, trajectoryFile: e.target.files[0] })}
                  required
                />
              </div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                <button type="submit" className="btn btn-primary" disabled={loading}>
                  {loading ? 'Uploading...' : 'Upload'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowUploadModal(false)}>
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

export default Trajectories;
