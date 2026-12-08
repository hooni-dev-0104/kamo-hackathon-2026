'use client';
import { useState } from 'react';
export function ShareButton() {
 const [message,setMessage]=useState('');
 return <div className="share-actions"><button className="primary-button" onClick={async()=>{try{await navigator.clipboard.writeText(window.location.href);setMessage('링크를 복사했어요.');}catch{setMessage('주소창의 링크를 복사해 주세요.');}}}>링크 복사</button><span role="status">{message}</span></div>;
}
