// Both website views use this same recording analysis. Playback never
// starts with a partial score or switches to microphone mode on failure.
import {analyse} from '../mus/show.js?v=41';
import {enrich} from './voices.mjs';
export async function analyseRecording(buffer,progress=()=>{}){
 const song=await analyse(buffer,p=>progress(.78*p),true);
 await enrich(buffer,song);
 progress(1);
 return song;
}
