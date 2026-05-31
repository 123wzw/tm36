import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';

const Dashboard = () => {
  const [stats, setStats] = useState({
    proteins: 0,
    trajectories: 0,
    analyses: 0
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const [proteinsRes = await axios.get('/api/proteins');
        const trajectoriesRes = await axios.get('/api/trajectories');
        
        setStats({
          proteins: proteinsRes.data.length || 0,
          trajectories: trajectoriesRes.data.length || 0,
          analyses: 0
        });
      } catch (error) {
        console.error('Error fetching stats:', error);
      } finally {
          setLoading(false);
      }
    };

    fetchStats();
  }, []);

  if (loading) {
    return <div>Loading...</div>;
  }

  return (
    <div>
      <div className="page-header">
        <h1>Dashboard</h1>
      </div>

      <div className="three-columns" style={{ marginBottom: '30px' }}>
        <div className="stat-box">
          <div className="value">{stats.proteins}</div>
          <div className="label">Proteins</div>
        </div>
        <div className="stat-box">
          <div className="value">{stats.trajectories}</div>
          <div className="label">Trajectories</div>
        </div>
        <div className="stat-box">
          <div className="value">{stats.analyses}</div>
          <div className="label">Analyses Run</div>
        </div>
      </div>

      <div className="two-columns">
        <div className="card">
          <h3>Quick Actions</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <Link to="/proteins" className="btn btn-primary" style={{ textDecoration: 'none', textAlign: 'center' }}>
              🧬 View All Proteins
            </Link>
            <Link to="/trajectories" className="btn btn-secondary" style={{ textDecoration: 'none', textAlign: 'center' }}>
              📊 View Trajectories
            </Link>
          </div>
        </div>

        <div className="card">
          <h3>Platform Overview</h3>
          <p style={{ color: '#7f8c8d', marginBottom: '15px', lineHeight: '1.6' }}>
            This platform provides comprehensive tools for protein structure analysis and molecular dynamics simulation visualization.
          </p>
          <ul style={{ color: '#34495e', paddingLeft: '20px' }}>
            <li style={{ marginBottom: '8px' }}>3D structure visualization with NGL</li>
            <li style={{ marginBottom: '8px' }}>MD trajectory playback</li>
            <li style={{ marginBottom: '8px' }}>RMSD, RMSF, DSSP analysis</li>
            <li style={{ marginBottom: '8px' }}>Contact maps and PCA</li>
            <li style={{ marginBottom: '8px' }}>Free energy surfaces</li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
