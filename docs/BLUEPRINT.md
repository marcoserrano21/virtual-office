# Blueprint

Floor plan, seen from above. Back wall at the top, the open side faces you. This is the 1.4.0 layout: the 1.3.0 plan with Killua's corner office added at the right end of the back row, the C-suite offices a little narrower to make room, and new shared rooms along the front.

```
 back wall (windows, one painting per office, the founder art, living walls)
+---------+----+----+----+----+----+----+----+----+----+----+---------+
| Founder |CEO |CMO |COO |CFO |CTO |CDO |CSO |CAIO|CAO |CCO | Point   |
| (Marco) |    |    |    |    |    |    |    |    |    |    | Guard   |
| 5.5 wide|  ten C-suite offices, 2.65 wide each, glass    | (Killua)| right
| usage   |  fronts with a door gap, low shared side walls | 4.0 wide| wall
| board   |                                                |         | (folds)
+---------+----+----+----+----+----+----+----+----+----+----+---------+
 aisle A  ..................................................................
+--------------+---------+---------+-------------+------------+-----------+
| Marketing    | Product | Clients | Engineering | Design     | Bot Lab   |
| (4 desks)    | (2)     | (2)     | (2)         | (3)        | (1) racks |
+--------------+---------+---------+-------------+------------+-----------+
 aisle B  ..................................................................
+-------------+-----------+--------------------+------------+-----------+
| Lounge      | Cafe      | Scoop Station      | Meeting    | Library   |
| sofas, 2    | coffee    | research screens   | Room       | shelves,  |
| TVs,        | bar,      | and Hange's desk   | table,     | bookcase, |
| gallery     | stools,   |                    | whiteboard | quiet nook|
| wall        | TV        |                    | wall, Yor  | (2 chairs)|
|             |           |                    | spot       |           |
+-------------+-----------+--------------------+------------+-----------+
 left wall: windows, the gallery, a living wall in the founder office
```

| Space | Size (floor units) | What makes it stand out |
|---|---|---|
| Founder office (Marco) | 5.5 wide | Most prominent: usage board, largest living wall, founder painting, leather armchair, warmest lamp. |
| Point Guard office (Killua) | 4.0 wide | One step below: feature painting, living wall, lake blue rug and armchair, two lamps. |
| C-suite offices | 2.65 wide each (3.05 in 1.3.1) | One painting, walnut desk, lamp, low shelf. |

Changes from 1.3.1: Break Room is now the Cafe. The Meeting Room took the old library corner and the Library took the old reading nook. The Yor spot (`YOR_CHAT_SPOT` in `src/scene/layout.ts`) is two chairs at a small round table in the Meeting Room, reserved, nothing built.

## Rules I followed
- Every zone has its name lettered into the front edge of its rug. Nothing sits on top of the lettering, and nothing tall stands right behind it from the camera's point of view. The tests check this.
- Killua's office has its own walls: shared side wall with the CCO office, a tall right wall on the floor edge that folds like the back and left walls, and a glass front with the door on the left.
- The offices share their side walls, so there are no double walls. The side walls stay lower than a bot's head so the default camera can see into every office.
- Each office gets the same cozy minimal kit: a dark desk, a lamp, a low shelf with books, a plant and one thing on the back wall. A few get one extra thing that says who sits there: a trophy for the CEO, an easel for the CDO, a telescope for the CSO, a clock for the COO.
- Pods are split by soft planters that stop well before the lettering. Each pod gets one prop that says what it does: a speaker and whiteboard for Marketing, a pegboard for Product, a sticky board for Clients, an easel for Engineering, a whiteboard and shelf for Design, racks for the Bot Lab.
- Desks face the camera so you can see who is at them.
- Walkways are two aisles plus the gaps between zones. Bots walk along those, never through furniture or walls.
