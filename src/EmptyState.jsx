import React from 'react';
import { FileText, Plus } from 'lucide-react';

export default function EmptyState({ icon: Icon = FileText, title, text, action, onAction }) {
  return <div className="empty-state"><span className="empty-icon"><Icon size={24} /></span><strong>{title}</strong><p>{text}</p>{action && <button className="button button-primary" onClick={onAction}><Plus size={16} /> {action}</button>}</div>;
}
