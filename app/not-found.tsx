import Link from 'next/link';
export default function NotFound(){return <main className="page-container empty-state"><p>이 여행은 아직 도착하지 않았어요.</p><h1>코스를 찾을 수 없어요</h1><p>삭제되었거나 공개되지 않은 여행일 수 있어요.</p><Link href="/">새로운 여행 시작하기 →</Link></main>;}
