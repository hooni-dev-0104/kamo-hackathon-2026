import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {return {name:'네컷여행',short_name:'네컷여행',description:'사진 최대 네 장으로 만드는 여행 일정',start_url:'/',display:'standalone',background_color:'#f8f7f2',theme_color:'#24685d',lang:'ko',icons:[{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'}]};}
