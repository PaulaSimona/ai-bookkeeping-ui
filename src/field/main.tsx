// CON-6P — the foreman's page, field.html (AM-542 B). Its own small bundle:
// React and the page's own files, nothing of the app.
import { createRoot } from 'react-dom/client';
import { FieldApp } from './FieldApp';
import './field.css';

const root = document.getElementById('field-root');
if (root) createRoot(root).render(<FieldApp />);
