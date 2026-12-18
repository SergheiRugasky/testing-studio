// Synthetic specification from the December 18 regression; no model logs.
export const original={cases:[
  {id:"T01",objective:"Verify a valid name is added and input clears",covers:["add","clear"],steps:[
    {"action":"fillName","value":"Alice"},
    {"action":"clickAdd"},
    {"action":"assertNames","value":["Alice"]},
    {"action":"assertInput","value":""}
  ]},
  {id:"T02",objective:"Verify insertion order and duplicate handling",covers:["order","duplicate"],steps:[
    {"action":"fillName","value":"Alice"},
    {"action":"clickAdd"},
    {"action":"fillName","value":"Bob"},
    {"action":"clickAdd"},
    {"action":"fillName","value":"Alice"},
    {"action":"clickAdd"},
    {"action":"assertNames","value":["Alice","Bob","Alice"]},
    {"action":"assertInput","value":""}
  ]},
  {id:"T03",objective:"Verify surrounding whitespace is trimmed from stored text",covers:["trim"],steps:[
    {"action":"fillName","value":"  Alice  "},
    {"action":"clickAdd"},
    {"action":"assertNames","value":["Alice"]},
    {"action":"assertInput","value":""}
  ]},
  {id:"T04",objective:"Verify HTML markup renders as literal text",covers:["markup"],steps:[
    {"action":"fillName","value":"<b>bold</b>"},
    {"action":"clickAdd"},
    {"action":"assertNames","value":["<b>bold</b>"]},
    {"action":"assertInput","value":""}
  ]},
  {id:"T05",objective:"Verify no item is created for empty or whitespace-only input",covers:["empty","whitespace"],steps:[
    {"action":"clickAdd"},
    {"action":"assertNames","value":[]},
    {"action":"fillName","value":"   "},
    {"action":"clickAdd"},
    {"action":"assertNames","value":[]}
  ]}
]};
export const repaired=
{id:"T02",objective:"Verify insertion order and duplicate handling",covers:["order","duplicate"],steps:[
    {"action":"fillName","value":"Alice"},
    {"action":"clickAdd"},
    {"action":"fillName","value":"Bob"},
    {"action":"clickAdd"},
    {"action":"fillName","value":"Charlie"},
    {"action":"clickAdd"},
    {"action":"fillName","value":"Alice"},
    {"action":"clickAdd"},
    {"action":"assertNames","value":["Alice","Bob","Charlie","Alice"]},
    {"action":"assertInput","value":""}
  ]};
