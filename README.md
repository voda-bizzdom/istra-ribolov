# Istra Ribolov

Free, ad-free fishing conditions app for Istria (saltwater, shore fishing). Installable on iPhone/Android as a web app (Share → Add to Home Screen).

Tabs: Map (satellite / map / night / depth, seamarks, depth contours, rain radar, compass, GPS speed, saved spots), Fish activity (solunar score with major/minor periods), Tides, Waves & sea (SST, currents, swell, wind waves), Weather (hourly + 16 days, radar), Sun & moon.
Days: 31 days back and up to 16 days ahead (tides/waves 8 days ahead); the calendar button loads any other date.

## Free data sources
- Weather, marine, tides, currents, sea temperature: [Open-Meteo](https://open-meteo.com) (CC BY 4.0, no key, free for non-commercial use)
- Sun and moon: [SunCalc](https://github.com/mourner/suncalc) (BSD), computed on the phone
- Maps: Esri World Imagery, OpenStreetMap, CARTO, [OpenSeaMap](https://openseamap.org) seamarks, [EMODnet Bathymetry](https://emodnet.ec.europa.eu/en/bathymetry) depth
- Rain radar: [RainViewer](https://www.rainviewer.com/api.html)
- Map library: [Leaflet](https://leafletjs.com) (BSD)

Not for navigation.

## Run locally
Any static web server, e.g. `python3 -m http.server` in this folder.
