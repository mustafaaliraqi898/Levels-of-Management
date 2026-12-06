import React from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import TeacherPortalApp from './TeacherPortalApp';
import '../index.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <TeacherPortalApp />
    </MotionConfig>
  </React.StrictMode>,
);