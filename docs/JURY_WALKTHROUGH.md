# MedBeacon jury walkthrough

Allow five minutes. Open the pages below in order before the presentation. The public demo uses synthetic data with a reference date of 8 December 2026. Say “four days from the demo date” when describing the starting forecast.

## Opening · 30 seconds

“A clinic has five vials left. Its supplier needs ten days to deliver. Across town, another facility holds the same medicine in a batch it may struggle to use before expiry. I built MedBeacon to help a supply coordinator answer three questions. Who will run out first? Can another facility safely help? What do we still need to buy?”

## Show one medicine across four screens

| Time | Page and action                                                                                                                                        | What to say                                                                                                                                                                                                                     |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:30 | [Command Center](https://med-beacon-virid.vercel.app/app). Show the network count, then leave the dashboard.                                           | “The coordinator oversees six facilities and nine medicines. I’ll follow one of them, ceftriaxone, through a decision.”                                                                                                         |
| 0:55 | [Stockout Forecasts at Facility A](https://med-beacon-virid.vercel.app/app/forecasts?facility=FAC-A). Inspect the MED-X row.                           | “Facility A uses about 1.28 vials per day. Five on the shelf gives roughly four days of cover. Watch what happens to the forecast when a delivery is expected.”                                                                 |
| 1:45 | [Expiry at Facility B](https://med-beacon-virid.vercel.app/app/expiry?facility=FAC-B). Find lot LOT-CX-2602 in the 30-day window.                      | “This batch has 40 vials and 22 days until expiry. At about one vial a day, B can use roughly 22. That leaves 18 potentially unused in the starting example.”                                                                   |
| 2:30 | [Redistribution for MED-X](https://med-beacon-virid.vercel.app/app/redistribution?medicine=MED-X). Show the B-to-A candidate or its recorded transfer. | “Fifteen vials can reach A in six hours. The engine checks the batch, the route, time to expiry and B’s own needs before recommending a quantity. A coordinator reviews the transfer.”                                          |
| 3:20 | Return to A’s forecast or B’s expiry table.                                                                                                            | If the transfer is approved, say “A still has five on the shelf, but now has 15 inbound. That moves projected stock cover from four to 16 days. At B, 15 are reserved and three remain at risk.”                                |
| 3:55 | [Procurement Planner](https://med-beacon-virid.vercel.app/app/procurement). Find FAC-D and MED-EPI.                                                    | “Sometimes there is no eligible donor. Here D has three ampoules against a reorder point of 17. The planner recommends a simulated order of 30. It accounts for expected supplies so the coordinator can avoid ordering twice.” |
| 4:40 | Stay on the planner and face the jury.                                                                                                                 | “One batch let us address two problems: a shortage at A and likely waste at B. When sharing cannot cover a need, the same coordinator can see what to order and why.”                                                           |

### If the numbers differ during the demo

On 11 December the public API showed the B-to-A transfer already approved. The four-day forecast and 18 at risk describe the original seed. The 16-day forecast and three at risk describe the approved state. The six-hour route is an estimate. Approval reserves stock and counts an expected arrival. Completion records the inventory movement. Show whichever state is on screen and use its labels. A completed or newly changed transfer can change the figures again. Leave shared demo state intact during the talk.

## Pages to keep for questions

| Page                                            | Use it when the jury asks                                                                                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Inventory & Facilities and the facility profile | “Where do the figures come from?” Show the batches, lot dates and quantities for one facility.                                                                     |
| What-If Simulator                               | “What if demand rises?” Change one scenario input and compare the result with its baseline. The scenario runs on a copy.                                           |
| AI Decision Center                              | “Where is the AI?” Forecasts and transfer rules generate the figures. The advisor explains them using a local engine. Gemini is optional for narrative generation. |
| Reports & Audit                                 | “Who approved this?” Show the recorded workflow and the report export options.                                                                                     |
| How Intelligence Works                          | “How do you calculate the forecast?” Open the method explanation and answer only the question asked.                                                               |

## Engineering answers

- **How does it work end to end?** A browser view calls the Express API. TypeScript services read synthetic batches, consumption, routes and incoming supplies. Domain functions calculate risk and recommendations. The API returns the numbers and reasons to the workspace.
- **How do you estimate demand?** The engine compares a recent weighted average and a damped trend using earlier time windows. It then projects daily stock, using the earliest-expiring usable batch first and counting expected deliveries. Sparse histories have a fallback.
- **How do you protect the sending clinic?** A donor has to retain stock for its own lead time and safety reserve. The route, storage requirements, arrival and batch shelf life must also work for the recipient.
- **How do you validate it?** The repository tests forecast behavior, stock conservation, transfer transitions, procurement, API responses and accessible interface behavior. Forecast backtests use earlier observations. Real-world accuracy and savings would need evaluation with operational data.
- **What would a pilot require?** A facility inventory feed, authenticated users in place of demo roles, durable shared storage for the deployment, and comparison of predictions with actual deliveries, demand and expiry.

**If you have only 90 seconds**, open the Facility A forecast, the Facility B expiry lot and the B-to-A transfer in separate tabs. Tell the five-vial story, show the approved quantity and finish with the change in projected cover. Keep procurement and the engineering explanation for questions.
