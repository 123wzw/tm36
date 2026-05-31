import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  HeatMap,
  Cell
} from 'recharts';

export const RMSDChart = ({ data }) => {
  if (!data || !data.rmsd) return null;

  const chartData = data.time_ns.map((time, i) => ({
    time: time.toFixed(2),
    rmsd: data.rmsd[i]
  }));

  return (
    <div className="chart-container">
      <h4 style={{ marginBottom: '15px', color: '#2c3e50' }}>
        RMSD Plot
      </h4>
      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#ecf0f1" />
          <XAxis 
            dataKey="time" 
            label={{ value: 'Time (ns)', position: 'bottom', offset: -5 }}
          />
          <YAxis 
            label={{ value: 'RMSD (Å)', angle: -90, position: 'insideLeft' }}
          />
          <Tooltip />
          <Legend />
          <Line 
            type="monotone" 
            dataKey="rmsd" 
            stroke="#3498db" 
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
      <div style={{ marginTop: '10px', fontSize: '0.9rem', color: '#7f8c8d' }}>
        <span>Mean: {data.mean?.toFixed(2)} Å | Std: {data.std?.toFixed(2)} Å
      </div>
    </div>
  );
};

export const RMSFChart = ({ data }) => {
  if (!data || !data.rmsf) return null;

  const chartData = data.residues.map((res, i) => ({
    residue: res,
    rmsf: data.rmsf[i]
  }));

  return (
    <div className="chart-container">
      <h4 style={{ marginBottom: '15px', color: '#2c3e50' }}>
        RMSF Plot
      </h4>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#ecf0f1" />
          <XAxis 
            dataKey="residue"
            label={{ value: 'Residue', position: 'bottom' }}
          />
          <YAxis 
            label={{ value: 'RMSF (Å)', angle: -90, position: 'insideLeft' }}
          />
          <Tooltip />
          <Bar dataKey="rmsf" fill="#27ae60" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const SecondaryStructureChart = ({ data }) => {
  if (!data || !data.ss_counts_per_frame) return null;

  const ssColors = {
    helix: '#3498db',
    sheet: '#e74c3c',
    coil: '#95a5a6',
    turn: '#f39c12',
    bend: '#27ae60'
  };

  const chartData = data.ss_counts_per_frame.map((counts, i) => ({
    frame: i,
    Helix: counts.helix,
    Sheet: counts.sheet,
    Coil: counts.coil,
    Turn: counts.turn,
    Bend: counts.bend
  }));

  return (
    <div className="chart-container">
      <h4 style={{ marginBottom: '15px', color: '#2c3e50' }}>
        Secondary Structure Evolution
      </h4>
      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#ecf0f1" />
          <XAxis dataKey="frame" label={{ value: 'Frame', position: 'bottom' }} />
          <YAxis label={{ value: 'Count', angle: -90, position: 'insideLeft' }} />
          <Tooltip />
          <Legend />
          <Line type="monotone" dataKey="Helix" stroke={ssColors.helix} strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="Sheet" stroke={ssColors.sheet} strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="Coil" stroke={ssColors.coil} strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="Turn" stroke={ssColors.turn} strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="Bend" stroke={ssColors.bend} strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export const RadiusOfGyrationChart = ({ data }) => {
  if (!data || !data.rg) return null;

  const chartData = data.time_ns.map((time, i) => ({
    time: time.toFixed(2),
    rg: data.rg[i]
  }));

  return (
    <div className="chart-container">
      <h4 style={{ marginBottom: '15px', color: '#2c3e50' }}>
        Radius of Gyration
      </h4>
      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#ecf0f1" />
          <XAxis dataKey="time" label={{ value: 'Time (ns)', position: 'bottom' }} />
          <YAxis label={{ value: 'Rg (Å)', angle: -90, position: 'insideLeft' }} />
          <Tooltip />
          <Line type="monotone" dataKey="rg" stroke="#9b59b6" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export const PCAProjectionChart = ({ data }) => {
  if (!data || !data.projections) return null;

  const chartData = data.projections.map((proj) => ({
    pc1: proj[0],
    pc2: proj[1]
  }));

  return (
    <div className="chart-container">
      <h4 style={{ marginBottom: '15px', color: '#2c3e50' }}>
        PCA Projection (PC1 vs PC2)
      </h4>
      <ResponsiveContainer width="100%" height={300}>
        <ScatterChart>
          <CartesianGrid strokeDasharray="3 3" stroke="#ecf0f1" />
          <XAxis 
            type="number" 
            dataKey="pc1" 
            name="PC1" 
            label={{ value: `PC1 (variance: ' + (data.variance_ratio?.[0] * 100).toFixed(1) + '%)', position: 'bottom' }}
          />
          <YAxis 
            type="number" 
            dataKey="pc2" 
            name="PC2" 
            label={{ value: `PC2 (variance: ' + (data.variance_ratio?.[1] * 100).toFixed(1) + '%)', angle: -90, position: 'insideLeft' }}
          />
          <Tooltip cursor={{ strokeDasharray: '3 3' }} />
          <Scatter name="Frames" data={chartData} fill="#3498db" />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
};

export const FESPlot = ({ data }) => {
  if (!data || !data.fes) return null;

  return (
    <div className="chart-container">
      <h4 style={{ marginBottom: '15px', color: '#2c3e50' }}>
        Free Energy Surface
      </h4>
      <div style={{ 
        width: '100%',
        height: '300px',
        position: 'relative',
        overflow: 'hidden',
        borderRadius: '4px'
      }}>
        <canvas id="fes-canvas" style={{ width: '100%', height: '100%' }} />
      </div>
      <div style={{ marginTop: '10px', textAlign: 'center' }}>
        <span style={{ fontSize: '0.85rem', color: '#7f8c8d' }}>
          Min: {data.min_free_energy?.toFixed(2)} kJ/mol | Max: {data.max_free_energy?.toFixed(2)} kJ/mol
        </span>
      </div>
    </div>
  );
};

export const ContactMapPlot = ({ data }) => {
  if (!data || !data.contacts) return null;

  return (
    <div className="chart-container">
      <h4 style={{ marginBottom: '15px', color: '#2c3e50' }}>
        Contact Map
      </h4>
      <div style={{ 
        width: '100%',
        height: '300px',
        position: 'relative'
      }}>
        <canvas id="contactmap-canvas" style={{ width: '100%', height: '100%' }} />
      </div>
      <div style={{ marginTop: '10px', textAlign: 'center' }}>
        <span style={{ fontSize: '0.85rem', color: '#7f8c8d' }}>
          Cutoff: {data.cutoff} Å | Contacts: {data.contacts?.length || 0}
        </span>
      </div>
    </div>
  );
};
