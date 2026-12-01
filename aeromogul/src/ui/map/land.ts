/** Land & borders geometry from Natural Earth (world-atlas TopoJSON) projected once into unit space. */
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import world from 'world-atlas/countries-50m.json';
import { project } from './projection';

let landPath: Path2D | null = null;
let borderPath: Path2D | null = null;
const S = 1000; // unit space scaled ×1000 for Path2D precision

function ringsToPath(p: Path2D, coords: number[][][]): void {
  for (const ring of coords) {
    let prevLon = ring[0][0];
    let off = 0;
    ring.forEach(([lon, lat], i) => {
      if (i > 0 && Math.abs(lon - prevLon) > 180) off += lon < prevLon ? 360 : -360;
      prevLon = lon;
      const [x, y] = project(lat, lon + off);
      if (i === 0) p.moveTo(x * S, y * S); else p.lineTo(x * S, y * S);
    });
    p.closePath();
  }
}
export function getLand(): { land: Path2D; borders: Path2D; scale: number } {
  if (!landPath) {
    const topo = world as unknown as Topology;
    const countries = topo.objects.countries as GeometryCollection;
    const fc = feature(topo, countries) as unknown as GeoJSON.FeatureCollection;
    landPath = new Path2D();
    for (const f of fc.features) {
      const g = f.geometry;
      if (!g) continue;
      if (g.type === 'Polygon') ringsToPath(landPath, g.coordinates as number[][][]);
      else if (g.type === 'MultiPolygon') for (const poly of g.coordinates as number[][][][]) ringsToPath(landPath, poly);
    }
    borderPath = new Path2D();
    const m = mesh(topo, countries, (a, b) => a !== b) as unknown as GeoJSON.MultiLineString;
    for (const line of m.coordinates) {
      line.forEach(([lon, lat], i) => { const [x, y] = project(lat, lon); if (i === 0) borderPath!.moveTo(x * S, y * S); else borderPath!.lineTo(x * S, y * S); });
    }
  }
  return { land: landPath, borders: borderPath!, scale: S };
}
