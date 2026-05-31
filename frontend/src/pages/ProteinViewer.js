import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import NGLViewer from '../components/NGLViewer';
import DockingViewer from '../components/DockingViewer';
import MutationViewer from '../components/MutationViewer';

const ProteinViewer = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [protein, setProtein] = useState(null);
  const [pdbContent, setPdbContent] = useState(null);
  const [representation, setRepresentation] = useState('cartoon');
  const [trajectories, setTrajectories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState('structure');

  const representations = [
    { value: 'cartoon', label: 'Cartoon' },
    { value: 'ball-and-stick', label: 'Ball & Stick' },
    { value: 'surface', label: 'Surface' },
    { value: 'backbone', label: 'Backbone' },
    { value: 'spacefill', label: 'Spacefill' },
    { value: 'licorice', label: 'Licorice' }
  ];

  useEffect(() => {
    const fetchData = async () => {
      try {
        const proteinRes = await axios.get(`/api/proteins/${id}`);
        setProtein(proteinRes.data);

        const pdbRes = await axios.get(`/api/proteins/${id}/pdb`);
        setPdbContent(pdbRes.data.pdb_content);

        const trajRes = await axios.get(`/api/trajectories?protein_id=${id}`);
        setTrajectories(trajRes.data);
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [id]);

  if (loading) {
    return <div>Loading...</div>;
  }

  if (!protein) {
    return <div>Protein not found</div>;
  }

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <button 
            className="btn btn-secondary" 
            style={{ marginRight: '15px' }}
            onClick={() => navigate('/proteins')}
          >
            ← Back
          </button>
          <h1 style={{ display: 'inline' }}>{protein.name}</h1>
          {protein.pdb_id && (
            <span style={{ 
              marginLeft: '15px', 
              color: '#3498db',
              fontSize: '1rem'
            }}>
              (PDB: {protein.pdb_id})
            </span>
          )}
        </div>
      </div>

      <div className="controls">
        <label style={{ alignSelf: 'center', color: '#34495e' }}>Representation:</label>
        <select
          value={representation}
          onChange={(e) => setRepresentation(e.target.value)}
          disabled={activeView !== 'structure'}
        >
          {representations.map((rep) => (
            <option key={rep.value} value={rep.value}>
              {rep.label}
            </option>
          ))}
        </select>
        
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '10px' }}>
          <button
            className={`btn ${activeView === 'structure' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setActiveView('structure')}
          >
            🔬 Structure
          </button>
          <button
            className={`btn ${activeView === 'docking' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setActiveView('docking')}
          >
            💊 Docking
          </button>
          <button
            className={`btn ${activeView === 'mutation' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setActiveView('mutation')}
          >
            🧬 Mutation
          </button>
        </div>
      </div>

      {activeView === 'structure' && (
        <NGLViewer 
          pdbContent={pdbContent} 
          representation={representation}
        />
      )}

      {activeView === 'docking' && (
        <DockingViewer 
          proteinId={parseInt(id)}
          pdbContent={pdbContent}
          onClose={() => setActiveView('structure')}
        />
      )}

      {activeView === 'mutation' && (
        <MutationViewer 
          proteinId={parseInt(id)}
          pdbContent={pdbContent}
          onClose={() => setActiveView('structure')}
        />
      )}

      <div className="two-columns" style={{ marginTop: '20px' }}>
        <div className="card">
          <h3>Protein Details</h3>
          <div style={{ display: 'grid', gap: '10px' }}>
            <div>
              <strong>Residues:</strong> {protein.num_residues}
            </div>
            <div>
              <strong>Sequence Length:</strong> {protein.sequence?.length || 'N/A'}
            </div>
            {protein.description && (
              <div>
                <strong>Description:</strong> {protein.description}
              </div>
            )}
          </div>
        </div>

        <div className="card">
          <h3>Trajectories ({trajectories.length})</h3>
          {trajectories.length === 0 ? (
            <p style={{ color: '#7f8c8d' }}>No trajectories uploaded yet</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {trajectories.map((traj) => (
                <div 
                  key={traj.id}
                  style={{
                    padding: '10px',
                    border: '1px solid #e0e0e0',
                    borderRadius: '4px',
                    cursor: 'pointer'
                  }}
                  onClick={() => navigate(`/analysis/${traj.id}`)}
                >
                  <strong>{traj.name}</strong>
                  <div style={{ fontSize: '0.85rem', color: '#7f8c8d' }}>
                    {traj.num_frames} frames
                  </div>
                </div>
              ))}
            </div>
          )}
          <button 
            className="btn btn-primary" 
            style={{ marginTop: '15px' }}
            onClick={() => navigate('/trajectories')}
          >
            Upload Trajectory
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProteinViewer;
