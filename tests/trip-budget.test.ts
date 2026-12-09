import assert from 'node:assert/strict';
import test from 'node:test';
import {getTripBudget} from '../lib/trip-budget';
import type {Course} from '../lib/types';

const evidence={source:'kakao_directions' as const,mode:'car' as const,duration_minutes:6,distance_meters:1000,checked_at:'2026-12-09T00:00:00.000Z'};
function course():Course {
 return {title:'일정',place:{name:'방문지',region:'대한민국 서울',confidence:1,reason:'사진'},summary:'방문',transport_overview:'이동',origin_departure:true,day_count:2,requested_day_count:1,extension_reason:'이동과 방문 시간을 확보했어요.',stops:[
  {day:1,time:'09:00',type:'transport',name:'출발',address:'서울',lat:37.5,lng:127,description:'이동',visit_duration_minutes:0,transport_mode:'택시',transport_duration_minutes:6,transport_evidence:evidence,transport_route_status:'available'},
  {day:1,time:'10:00',type:'sight',name:'명소',address:'서울',lat:37.51,lng:127,description:'방문',source_place_index:0,visit_duration_minutes:45,transport_mode:'버스',transport_duration_minutes:40},
  {day:2,time:'10:00',type:'food',name:'식당',address:'서울',lat:37.52,lng:127,description:'식사',visit_duration_minutes:45,transport_mode:'도보',transport_duration_minutes:10},
  {day:2,time:'12:00',type:'cafe',name:'카페',address:'서울',lat:37.53,lng:127,description:'휴식',visit_duration_minutes:30},
 ]};
}

test('mixed modes add only scheduled minutes and separate verified car evidence from AI estimates',()=>{
 const result=getTripBudget(course());
 assert.equal(result.totalTravelMinutes,56);assert.equal(result.verifiedDrivingMinutes,6);assert.equal(result.estimatedTravelMinutes,50);
 assert.equal(result.verifiedDrivingLegCount,1);assert.equal(result.estimatedLegCount,2);assert.equal(result.unknownLegCount,0);
 assert.equal(result.totalVisitMinutes,120);assert.equal(result.minimumVisitKnown,true);assert.equal(result.travelMinutesComplete,true);
 assert.equal(result.parking,'not_available');assert.equal(result.extended,true);assert.equal(result.extensionReason,course().extension_reason);
 assert.deepEqual(result.days.map(day=>[day.totalTravelMinutes,day.totalVisitMinutes,day.firstTime,day.lastTime]),[[46,45,'09:00','10:00'],[10,75,'10:00','12:00']]);
});

test('initial travel is included once only when the first stop is not the origin departure',()=>{
 const input=course();input.initial_transport_duration_minutes=120;
 assert.equal(getTripBudget(input).totalTravelMinutes,56);
 input.origin_departure=false;const budget=getTripBudget(input);
 assert.equal(budget.totalTravelMinutes,176);assert.equal(budget.estimatedTravelMinutes,170);assert.equal(budget.estimatedLegCount,3);
 assert.equal(budget.days[0].totalTravelMinutes,166);
 delete input.initial_transport_duration_minutes;
 assert.equal(getTripBudget(input).unknownLegCount,1);assert.equal(getTripBudget(input).totalTravelMinutes,56);assert.equal(getTripBudget(input).travelMinutesComplete,false);
});

test('last visit counts but the last stop never contributes a nonexistent outgoing leg',()=>{
 const input=course();input.stops[3].transport_duration_minutes=999;input.stops[3].transport_evidence=evidence;
 input.stops[3].source_place_index=0;
 const result=getTripBudget(input);assert.equal(result.totalTravelMinutes,56);assert.equal(result.totalVisitMinutes,120);assert.equal(result.conflictingEvidenceLegCount,0);
});

test('legacy unknown timings remain unknown rather than inferred from text or fabricated visit floors',()=>{
 const input=course();delete input.origin_departure;
 for(const stop of input.stops){delete stop.transport_duration_minutes;delete stop.visit_duration_minutes;delete stop.transport_evidence;stop.transport_to_next='도보 10분';}
 const result=getTripBudget(input);assert.equal(result.totalTravelMinutes,null);assert.equal(result.totalVisitMinutes,null);
 assert.equal(result.unknownLegCount,4);assert.equal(result.unknownVisitCount,4);assert.equal(result.minimumVisitKnown,false);
 assert.equal(result.verifiedDrivingMinutes,0);assert.equal(result.estimatedTravelMinutes,0);
});

test('shared pace supplies missing visit floors while persisted visit minutes stay authoritative',()=>{
 const input=course();input.pace='relaxed';for(const stop of input.stops)delete stop.visit_duration_minutes;
 input.stops[2].visit_duration_minutes=80;
 const result=getTripBudget(input);assert.equal(result.totalVisitMinutes,180); // transport0 + sight60 + persistedmeal80 + cafe40.
 assert.equal(result.minimumVisitKnown,true);assert.equal(result.unknownVisitCount,0);
});

test('contradictory car evidence never inflates or falsely verifies selected-mode travel budgets',()=>{
 const input=course();input.stops[0].transport_duration_minutes=40;
 input.stops[1].transport_evidence=evidence;input.stops[1].transport_duration_minutes=6;
 const result=getTripBudget(input);
 assert.equal(result.totalTravelMinutes,56);assert.equal(result.verifiedDrivingMinutes,0);assert.equal(result.estimatedTravelMinutes,56);
 assert.equal(result.verifiedDrivingLegCount,0);assert.equal(result.estimatedLegCount,3);assert.equal(result.conflictingEvidenceLegCount,2);
 input.stops[0].transport_duration_minutes=6;input.stops[0].transport_route_status='unavailable';
 assert.equal(getTripBudget(input).verifiedDrivingLegCount,0);
 delete input.stops[0].transport_mode;delete input.stops[0].transport_route_status;
 assert.equal(getTripBudget(input).verifiedDrivingLegCount,0);
});

test('safe older explicit car evidence can match without a route status, and stale extension text is hidden',()=>{
 const input=course();delete input.stops[0].transport_route_status;input.requested_day_count=2;
 const result=getTripBudget(input);assert.equal(result.verifiedDrivingLegCount,1);assert.equal(result.extended,false);assert.equal(result.extensionReason,null);
 input.day_count=1;assert.equal(getTripBudget(input).dayCount,2);
});

test('a requested text waypoint keeps its minimum visit time in the final budget',()=>{
 const plan=course();plan.pace='relaxed';plan.waypoints=[{name:'카페',region:'대한민국 서울',confidence:1,reason:'직접 추가'}];
 plan.stops[3]={...plan.stops[3],source_waypoint_index:0,visit_duration_minutes:undefined};
 const budget=getTripBudget(plan);assert.equal(budget.totalVisitMinutes,150);assert.equal(budget.days[1].totalVisitMinutes,105);assert.equal(budget.unknownVisitCount,0);
});
