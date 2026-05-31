import React from 'react';
import { NavLink } from 'react-router-dom';

const Sidebar = () => {
  return (
    <aside className="sidebar">
      <h2>🧬 Protein Analysis</h2>
      <nav>
        <ul>
          <li>
            <NavLink to="/" end>Dashboard</NavLink>
          </li>
          <li>
            <NavLink to="/proteins">Proteins</NavLink>
          </li>
          <li>
            <NavLink to="/trajectories">Trajectories</NavLink>
          </li>
        </ul>
      </nav>
    </aside>
  );
};

export default Sidebar;
