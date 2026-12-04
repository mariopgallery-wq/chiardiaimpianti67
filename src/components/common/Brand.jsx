import React from 'react';
import { LOGO_URL } from '../../config/branding.js';

export default function Brand({ compact = false }) {
  return <div className={`brand-lockup ${compact ? 'brand-lockup-compact' : ''}`}>
    <div className="brand-mark"><img src={LOGO_URL} alt="" /></div>
    <div className="brand-wording"><strong>PREVENTIVI<span>PRO</span></strong><small>CHIARADIA IMPIANTI</small></div>
  </div>;
}
