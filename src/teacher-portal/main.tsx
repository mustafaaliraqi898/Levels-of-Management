import React from 'react';
import { createRoot } from 'react-dom/client';
import TeacherPortalApp from './TeacherPortalApp';
import '../index.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <TeacherPortalApp />
  </React.StrictMode>,
);