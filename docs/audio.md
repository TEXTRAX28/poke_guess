# PokeGuess audio

The score uses original note patterns, synthesised in the browser. Start the development server and open `/dev/audio.html` to hear each theme, intensity setting, move and cue. There are no audio downloads.

| Track | Key and tempo | Arrangement |
| --- | --- | --- |
| Home | D major, 126 BPM | A 16-bar march. Triangle bass and noise offbeats carry a narrow-pulse lead. Setup keeps the same playhead and lowers the track gain. |
| Battle | A minor, 160 BPM | An eight-bar loop. Bass ostinato and drums open the fight. The second hit adds the lead at the next bar. One HP adds a high arpeggio and quicker hats. The last five seconds accent the sixteenth-note hats. |
| Result | F major, 96 BPM | An eight-bar, wide-pulse answering phrase over a sustained triangle bass. It begins after the victory or escape cue. |
| Encounter | Chromatic, 1.44 s | An ascending broken pulse introduces the opponent. |
| KO and victory | D major, 5.04 s fanfare | A descending triangle and short noise burst accompany the fall. The celebration answers with a syncopated pulse phrase. |
| Escape | Descending minor, 2 s | A short falling line leaves space for the result music. |
| Evolution and arrival | Rising arpeggios, 6.5 s build / 3 s arrival | Each silhouette change adds one higher triangle note. The arrival phrase enters over the revealed colours. Skipping fades out the remaining build. |

The `songs` data in `web/assets/audio.js` gives each bar a bass root and an eight-note phrase. Edit its semitone offsets and rests or change `bpm`. `Instrument.step` schedules sixteenth notes against the audio clock. `phrases`, `moves` and `Instrument.cue` control short events. The two pulse waves use 12.5% and 50% duty, with triangle oscillators and a seeded noise buffer for percussion.

The Music switch controls themes, the encounter sting, victory and escape music, the evolution build and arrival fanfare. Sound FX controls moves, misses, the faint sound, interface clicks and the notes marking individual silhouette changes. The speaker mutes both.

All sources share a single audio context, a 0.3 master gain and a compressor. The scheduler looks ahead by 140 ms. Track changes crossfade over 300 ms. Effects duck music gain to 0.5 for roughly 6 dB of headroom. The context suspends in hidden tabs and fades back on return.
