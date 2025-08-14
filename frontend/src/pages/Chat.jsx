import { useEffect, useState } from 'react';
import { UseSocket } from '../providers/socket';
import { useParams } from 'react-router-dom';

export default function Chat({ username, onClose }) {
    const socket = UseSocket();
    const { roomId } = useParams();
    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState('');

    useEffect(() => {
        socket.on('chat-message', (data) => {
            setMessages(prev => [...prev, data]);
        });
        return () => {
            socket.off('chat-message');
        };
    }, [socket]);

    const sendMessage = () => {
        if (!newMessage.trim()) return;
        socket.emit('chat-message', {
            roomId,
            message: newMessage,
            sender: username,
            time: new Date().toISOString()
        });
        setNewMessage('');
    };

    return (
        <div style={{
            position: 'absolute',
            bottom: '20px', // spacing from bottom
            right: '20px',  // spacing from right
            width: '360px',
            height: '420px',
            background: '#fff',
            borderRadius: '8px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
        }}>
            {/* Chat Header */}
            <div style={{
                padding: '10px',
                background: '#222',
                color: '#fff',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
            }}>
                <span>Chat</span>
                <button
                    style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#fff',
                        fontSize: '1.2em',
                        cursor: 'pointer'
                    }}
                    onClick={onClose}
                >
                    ✖
                </button>
            </div>

            {/* Messages */}
            <div style={{
                flex: 1,
                padding: '10px',
                overflowY: 'auto',
                background: '#f9f9f9'
            }}>
                {messages.map((msg, idx) => (
                    <div key={idx} style={{
                        marginBottom: '10px',
                        padding: '6px 8px',
                        background: msg.sender === username ? '#e0f7fa' : '#fff',
                        borderRadius: '6px'
                    }}>
                        <strong>{msg.sender}:</strong> {msg.message}
                        <div style={{ fontSize: '0.7em', color: '#777' }}>
                            {new Date(msg.time).toLocaleTimeString()}
                        </div>
                    </div>
                ))}
            </div>

            {/* Input */}
            <div style={{
                padding: '10px',
                display: 'flex',
                borderTop: '1px solid #ddd',
                background: '#fff'
            }}>
                <input
                    type="text"
                    value={newMessage}
                    onChange={e => setNewMessage(e.target.value)}
                    style={{
                        flex: 1,
                        padding: '8px',
                        borderRadius: '4px',
                        border: '1px solid #ccc',
                        marginRight: '5px'
                    }}
                    placeholder="Type a message..."
                    onKeyDown={e => e.key === 'Enter' && sendMessage()}
                />
                <button
                    onClick={sendMessage}
                    style={{
                        background: '#007bff',
                        color: '#fff',
                        border: 'none',
                        padding: '8px 12px',
                        borderRadius: '4px',
                        cursor: 'pointer'
                    }}
                >
                    Send
                </button>
            </div>
        </div>
    );
}
