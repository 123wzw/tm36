import React from 'react';
import { Routes, Route } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import Proteins from './pages/Proteins';
import ProteinViewer from './pages/ProteinViewer';
import Trajectories from './pages/Trajectories';
import Analysis from './pages/Analysis';

function App() {
  return (
    <div className="app-container">
      <Sidebar />
      <main className="main-content">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/proteins" element={<Proteins />} />
          <Route path="/proteins/:id" element={<ProteinViewer />} />
          <Route path="/trajectories" element={<Trajectories />} />
          <Route path="/analysis/:trajectoryId" element={<Analysis />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
