export function Scenery({ region = 'jeju' }: { region?: string }) {
  return <svg className="scenery" viewBox="0 0 600 400" role="img" aria-label={region === 'busan' ? '부산 바다와 다리 일러스트' : region === 'gangneung' ? '강릉 바다와 소나무 일러스트' : '제주 성산일출봉과 바다 일러스트'}>
    <defs><linearGradient id={`sky-${region}`} x2="0" y2="1"><stop stopColor="#b9d8d3"/><stop offset="1" stopColor="#f3e6ce"/></linearGradient><linearGradient id={`sea-${region}`} x2="0" y2="1"><stop stopColor="#4b9c9d"/><stop offset="1" stopColor="#1b6d73"/></linearGradient></defs>
    <path fill={`url(#sky-${region})`} d="M0 0h600v400H0z"/><circle cx="458" cy="83" r="35" fill="#fae8b7"/>
    <path fill={`url(#sea-${region})`} d="M0 205h600v195H0z"/>
    {region === 'busan' ? <g stroke="#f4e8cf" fill="none"><path strokeWidth="5" d="M0 247 600 210M160 243V112m285 111V98"/><path strokeWidth="3" d="M0 180Q160 320 160 112Q300 300 445 98Q445 240 600 169"/>{Array.from({length:13},(_,i)=><path key={i} strokeWidth="1.4" d={`M${i*45+20} 222v-45`}/>)}</g> : <><path d="m110 210 45-42 26-66 67 7 32-24 73 14 36 41 24 67Z" fill="#476d59"/><path d="m155 168 26-66 67 7 32-24 73 14-27 18-67 14-46-7-23 47Z" fill="#7f9368"/><path d="m110 210 45-42 35 3 23-47 25 10-8 76Z" fill="#658467"/></>}
    <path d="M0 334Q130 295 250 329t350-2v73H0Z" fill="#e8d4af"/><path d="M0 329q125-35 250 0t350-9" fill="none" stroke="#f8f1db" strokeWidth="8"/>
    <g opacity=".35" stroke="#d7efea" strokeWidth="3"><path d="M30 239h70m370 14h90M210 273h116M35 294h100m302-7h75"/></g>
    <path d="M450 400q12-76 33-117m-3 47 43-34m-54 62-28-45" stroke="#426851" strokeWidth="9" fill="none"/><g fill="#466e54"><ellipse cx="491" cy="281" rx="50" ry="12" transform="rotate(-16 491 281)"/><ellipse cx="522" cy="295" rx="36" ry="11"/><ellipse cx="441" cy="316" rx="36" ry="12" transform="rotate(16 441 316)"/></g>
  </svg>;
}
