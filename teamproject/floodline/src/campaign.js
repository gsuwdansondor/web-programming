
const FloodlineCampaign = (() => {
  const slab = (id, x1, x2, z1, z2, top) => ({ id, x1, x2, z1, z2, top });
  const chapters = [
    {
      title: 'The Last Tram', area: 'Market district', clock: 'Tram departs',
      summary: 'Find Min-jun aboard the last evacuation tram before it leaves the river district.',
      win: 'You found Min-jun. The tram is stopped at a flooded underpass. The crew needs you at the pump station.',
      loss: 'The last tram left the station.'
    },
    {
      title: 'Kill the Current', area: 'Pump station', clock: 'Water overtops',
      summary: 'Reach both pump controls, drain the spillway, and cross to the access stairs.',
      win: 'The spillway is clear. You and Min-jun reach the broadcast tower, where the rescue crew is searching for a landing signal.',
      loss: 'The surge overwhelmed the pump station.',
      duration: { story: 145, trial: 80 },
      water: [3.9,6.7], drained: 1.65,
      spawn: { x:0, y:4.7, z:5.1, surface:'pumpEntry' },
      checkpoint: { x:0, y:6.35, z:-21.2, surface:'control' },
      platforms: [
        slab('pumpEntry',-6.8,6.8,-7,9,4.7),
        slab('control',-8.8,8.8,-24,-7,6.35),
        slab('channel',-2.5,2.5,-43,-24,3.35),
        slab('spillway',-6.3,6.3,-53,-43,4.8),
        slab('serviceExit',-6.3,6.3,-70,-53,6.65)
      ],
      switches: [
        { x:-6.1, y:6.35, z:-13.6, label:'West pump' },
        { x:6.0, y:6.35, z:-19.4, label:'East pump' }
      ],
      gate: { x:0, y:3.35, z:-25.5, label:'Spillway crossing' },
      exit: { x:0, y:6.65, z:-65.2, label:'Tower access' },
      sectors: ['Tram siding','Control deck','Draining spillway','Service stairs'],
      radio: {
        start:['MIN-JUN','The underpass is flooded. Climb to the pump deck and switch both pumps on.'],
        pumpOne:['JI-WON','One pump is running. I need the second to drain the crossing.'],
        drain:['MIN-JUN','The pumps are clearing the spillway. Wait for the walkway to surface, then cross.'],
        stairs:['JI-WON','I made it across. Taking the service stairs to the broadcast tower.']
      }
    },
    {
      title: 'Last Signal', area: 'Broadcast tower', clock: 'Rescue window',
      summary: 'Climb the tower, hold the beacon signal, and board the rescue helicopter.',
      win: 'The helicopter lifts you and Min-jun above the flood. The crew has the tower coordinates and can return for the people below.',
      loss: 'The rescue helicopter had to turn back.',
      duration: { story: 155, trial: 85 },
      water: [4.55,11.9],
      spawn: { x:0, y:6.7, z:5.6, surface:'lobby' },
      checkpoint: { x:0, y:12.2, z:-48.7, surface:'tower' },
      platforms: [
        slab('lobby',-7,7,-7,9,6.7),
        slab('stairs',-6,6,-20,-7,8.45),
        slab('terrace',-6,3,-30,-20,10.3),
        slab('mast',-5.7,3,-45,-33,10.45),
        slab('tower',-6,6,-56,-45,12.2),
        slab('helipad',-7.5,7.5,-73,-56,14.1)
      ],
      beacon: { x:-3.0, y:14.1, z:-60, label:'Rescue beacon' },
      exit: { x:0, y:14.1, z:-66.3, label:'Rescue helicopter' },
      signalTime: 3.6, approachTime: 3.3,
      sectors: ['Tower lobby','Transmitter roof','Cable gap','Broadcast deck','Helipad'],
      radio: {
        start:['RESCUE','We can see the tower, but the rain is hiding the helipad. Reach the beacon and hold the signal.'],
        terrace:['JI-WON','The cable bridge is down. I can make the jump to the opposite roof.'],
        tower:['MIN-JUN','I see the landing lights. The beacon panel is on the left.'],
        signal:['RESCUE','Signal received. Moving in. Wait for us to touch down.'],
        landing:['RESCUE','We are on the pad. Get aboard!']
      }
    }
  ];
  return { chapters };
})();
