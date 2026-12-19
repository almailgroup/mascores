import { describe, expect, it } from 'vitest';
import { matchAlertPhase } from './match-alert-phase';
describe('match period notifications',()=>{
  it('announces kickoff',()=>expect(matchAlertPhase({status:'live',timer_elapsed_seconds:0})?.key).toBe('kickoff'));
  it('announces halftime under the kickoff preference',()=>expect(matchAlertPhase({status:'ht',timer_elapsed_seconds:2700})).toEqual({key:'halftime',title:'Half time',category:'kickoff'}));
  it('announces second half rather than repeating kickoff',()=>expect(matchAlertPhase({status:'live',period:'2h',timer_elapsed_seconds:2700})?.key).toBe('secondHalf'));
  it('distinguishes explicitly selected extra time break from halftime',()=>expect(matchAlertPhase({status:'ht',period:'et1',timer_elapsed_seconds:6300})?.key).toBe('etBreak'));
  it.each([5400, 5401, 6300, 7800, 10800])('keeps second-half alerts unchanged at %s seconds', (seconds)=>{
    expect(matchAlertPhase({status:'live',period:'2h',timer_elapsed_seconds:seconds})?.key).toBe('secondHalf');
  });
  it('never advances a first-half or legacy row from its clock',()=>{
    expect(matchAlertPhase({status:'live',period:'1h',timer_elapsed_seconds:8100})?.key).toBe('kickoff');
    expect(matchAlertPhase({status:'live',timer_elapsed_seconds:8100})?.key).toBe('kickoff');
    expect(matchAlertPhase({status:'ht',period:'1h',timer_elapsed_seconds:8100})?.key).toBe('halftime');
  });
  it('announces explicit period-only changes even without a clock change',()=>{
    expect(matchAlertPhase({status:'live',period:'2h',timer_elapsed_seconds:7800})?.key).toBe('secondHalf');
    expect(matchAlertPhase({status:'live',period:'et1',timer_elapsed_seconds:7800})?.key).toBe('etStart');
    expect(matchAlertPhase({status:'live',period:'et2',timer_elapsed_seconds:7800})?.key).toBe('etSecond');
  });
  it('keeps short halves and full time independent of elapsed boundaries',()=>{
    expect(matchAlertPhase({status:'live',period:'2h',half_minutes:20,timer_elapsed_seconds:4800})?.key).toBe('secondHalf');
    expect(matchAlertPhase({status:'ft',period:'2h',timer_elapsed_seconds:7800})?.key).toBe('final');
  });
  it('announces a shootout',()=>expect(matchAlertPhase({status:'live',home_pen:0})?.key).toBe('shootout'));
});