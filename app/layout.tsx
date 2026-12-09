import { AuthHeader } from '@/components/AuthHeader';
import type { Metadata, Viewport } from 'next';
import './globals.css';
export const viewport: Viewport = {width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#24685d'};
export const metadata: Metadata = { appleWebApp:{capable:true,title:'네컷여행',statusBarStyle:'default'}, title: '네컷여행', description: '사진 최대 네 장으로 만드는 나만의 여행 일정' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ko"><body><AuthHeader/>{children}</body></html>; }
