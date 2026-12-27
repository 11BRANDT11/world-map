# World map

A 3D globe you can zoom from space down to street level, with street names, 3D buildings, population numbers and ancient sites.

## Where the data comes from

- Globe: [CesiumJS](https://cesium.com/platform/cesiumjs/) (Apache 2.0)
- Streets, borders and buildings: [OpenFreeMap](https://openfreemap.org), [OpenMapTiles](https://openmaptiles.org), data from [OpenStreetMap](https://www.openstreetmap.org/copyright)
- World photo: [Sentinel-2 cloudless 2016 by EOX](https://s2maps.eu) (contains modified Copernicus Sentinel data 2016)
- US photos: U.S. Geological Survey
- Site photos: modified Copernicus Sentinel-2 data
- Heights: [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/)
- Economy, trade goods, trade partners, languages and religions: CIA World Factbook, final edition (public domain), through [factbook.json](https://github.com/factbook/factbook.json), and the World Bank (CC BY 4.0)
- Numbers: World Bank, European Commission GHS-POP, US Census Bureau
- Density glow: Kontur Population, November 2023 (CC BY)
- City lights: NASA and NOAA, 2012
- State and province borders and names: Natural Earth
- Town names: [GeoNames](https://www.geonames.org) (CC BY 4.0), through [all-the-cities](https://github.com/zeke/all-the-cities)

## Changing it

The page's code is in `source/src`, starting from `app.js`. In `source`, run `npm install`, then
`npx esbuild src/app.js --bundle --minify --outfile=../app.js`.
