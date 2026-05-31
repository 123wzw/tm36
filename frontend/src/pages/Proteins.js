import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

const Proteins = () => {
  const [proteins, setProteins] = useState([]);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadData, setUploadData] = useState({
    name: '',
    pdbId: '',
    description: '',
    pdbFile: null
  });
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetchProteins();
  }, []);

  const fetchProteins = async () => {
    try {
      const response = await axios.get('/api/proteins');
      setProteins(response.data);
    } catch (error) {
      console.error('Error fetching proteins:', error);
    }
  };

  const handleFileChange = (e) => {
    setUploadData({
      ...uploadData,
      pdbFile: e.target.files[0]
    });
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!uploadData.pdbFile) {
      const formData = new FormData();
      formData.append('name', uploadData.name);
      formData.append('pdb_id', uploadData.pdbId);
      formData.append('description', uploadData.description);
      formData.append('pdb_file', uploadData.pdbFile);

      setLoading(true);
      try {
        await axios.post('/api/proteins', formData, {
          headers: {
            'Content-Type': 'multipart/form-data'
          }
        });
        setShowUploadModal(false);
        setUploadData({ name: '', pdbId: '', description: '', pdbFile: null });
        fetchProteins();
      } catch (error) {
          alert('Upload failed');
        } finally {
        setLoading(false);
      }
    }
  };

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>Proteins</h1>
        <button className="btn btn-primary" onClick={() => setShowUploadModal(true)}>
          + Upload Protein
        </button>
      </div>

      {proteins.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '60px 20px' }}>
          <div style={{ fontSize: '4rem', marginBottom: '20px' }}>🧬</div>
          <h3 style={{ marginBottom: '10px' }}>No proteins yet</h3>
          <p style={{ color: '#7f8c8d', marginBottom: '20px' }}>
            Upload a PDB file to get started
          </p>
          <button className="btn btn-primary" onClick={() => setShowUploadModal(true)}>
            Upload Your First Protein
          </button>
        </div>
      ) : (
        <div className="grid">
          {proteins.map((protein) => (
            <div
              key={protein.id} className="protein-card" onClick={() => navigate(`/proteins/${protein.id}`}>
              <h4>{protein.name}</h4>
              {protein.pdb_id && (
                <p style={{ color: '#3498db', marginBottom: '8px' }}>
                  PDB ID: {protein.pdb_id}
                </p>
              )}
              <p>Residues: {protein.num_residues}</p>
              {protein.description && (
                <p style={{ marginTop: '10px', fontSize: '0.85rem' }}>
                  {protein.description.substring(0, 100)}
                  {protein.description.length > 100 && '...'}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {showUploadModal && (
        <div className="modal">
          <div className="modal-content">
            <div className="modal-header">
              <h3>Upload Protein</h3>
              <button className="close-btn" onClick={() => setShowUploadModal(false)}>
              ×
            </button>
            </div>
            <form onSubmit={handleUpload}>
              <div className="form-group">
                <label>Protein Name *</label>
                <input
                  type="text"
                  value={uploadData.name}
                  onChange={(e) => setUploadData({ ...uploadData, name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>PDB ID (optional)</label>
                <input
                  type="text"
                  value={uploadData.pdbId}
                  onChange={(e) => setUploadData({ ...uploadData, pdbId: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Description (optional)</label>
                <textarea
                  rows="3"
                  value={uploadData.description}
                  onChange={(e) => setUploadData({ ...uploadData, description: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>PDB File *</label>
                <input
                  type="file"
                  accept=".pdb"
                  onChange={handleFileChange}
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

export default Proteins;
