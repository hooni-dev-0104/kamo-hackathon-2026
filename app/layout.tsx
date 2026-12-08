import { AuthHeader } from '@/components/AuthHeader';
import type { Metadata, Viewport } from 'next';
import './globals.css';
export const viewport: Viewport = {width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#24685d'};
export const metadata: Metadata = { appleWebApp:{capable:true,title:'한 장의 여행',statusBarStyle:'default'}, title: '한 장의 여행', description: '사진 한 장에서 시작되는 나만의 하루 여행' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ko"><body><AuthHeader/>{children}</body></html>; }
