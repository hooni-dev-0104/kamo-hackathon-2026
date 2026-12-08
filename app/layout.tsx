import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: '한 장의 여행', description: '사진 한 장에서 시작되는 나만의 하루 여행' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ko"><body>{children}</body></html>; }
