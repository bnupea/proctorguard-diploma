import React, { useState, useEffect } from 'react';
import { AlertTriangle, UserX, MonitorOff, Copy, BellRing } from 'lucide-react';
import './ViolationToast.css';

const ICONS = {
    'tab_switch': <MonitorOff size={20} />,
    'no_face': <UserX size={20} />,
    'multiple_faces': <UserX size={20} />,
    'copy_attempt': <Copy size={20} />,
    'default': <AlertTriangle size={20} />
};

export const ViolationToast = ({ notifications, removeNotification }) => {
    return (
        <div className="toast-container">
            {notifications.map(notif => (
                <div key={notif.id} className="toast-item slide-in">
                    <div className="toast-icon">
                        {ICONS[notif.type] || ICONS['default']}
                    </div>
                    <div className="toast-content">
                        <h4>{notif.title || 'Violation Detected'}</h4>
                        <p>{notif.message}</p>
                    </div>
                    <button className="toast-close" onClick={() => removeNotification(notif.id)}>&times;</button>
                </div>
            ))}
        </div>
    );
};

export default ViolationToast;
