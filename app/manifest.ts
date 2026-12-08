import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {return {name:'한 장의 여행',short_name:'한 장의 여행',description:'사진 한 장으로 만드는 하루 여행',start_url:'/',display:'standalone',background_color:'#f8f7f2',theme_color:'#24685d',lang:'ko',icons:[{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'}]};}
