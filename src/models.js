/**
 * Point-model configuration and shared tag lookup for geometry catalogs.
 * Any config value can reference a tag, e.g. scale: { tag: 'height', default: 1 }.
 */

// Point models are the only non-repeated models configured here.
//Implemented tag-driven configuration across all three modules. Use { tag, default } anywhere in a mapping or repetition setting; for example, height can drive scale:
	//config: {
    //scale: { tag: 'height', type: 'number', default: 1 },
   // heightOffset: { tag: 'min_height', type: 'number', default: 0 }}
	//The same syntax works for repetition settings, such as interval, spacing, and maxModels. Numeric tag values are converted to numbers; default is used if a tag is missing or invalid. Optional types include number, string, boolean, and json.
// GeoJSON zone override (points). Copy the default entry, keep the same tags,
// add `geojson` and the model/scale the zone should use instead:
//
//   { tags: ['amenity=bench'], model: 'w_amenity_bench.gltf', geometryType: 'point',
//     config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },
//   { tags: ['amenity=bench'], geojson: 'limit_molivent', model: 'w_amenity_bench.gltf',
//     geometryType: 'point', config: { scale: 2.0, heightOffset: 0.0, rotation: [0, 0, 0] } },
//
// The geojson is a file in src/ (with or without '.geojson'), an array of names
// also works. It only applies inside its polygon; a missing file logs one warning
// and the entry without `geojson` stays in charge.
// Test: a bench inside the polygon uses the second entry's model/scale, a bench
// outside it uses the first; a missing file logs one warning and leaves the
// first entry in charge.
const nodeModelMappings = [
    { tags: ['amenity=bench'], model: 'w_amenity_bench.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },  // seat faces +X, so PI/2 turns it 90 deg right: the direction tag lands on the seat side (fence behind)
    { tags: ['amenity=bicycle_parking'], model: 'w_amenity_bicycle_parking.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Bicycle parking model for amenity=bicycle_parking
    { tags: ['amenity=charging_station'], model: 'w_amenity_charging_station.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Charging_station
    { tags: ['amenity=drinking_water'], model: 'w_amenity_drinking_water.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },  // spout faces +X, so PI/2 turns it 90 deg right: the direction tag lands on the spout side 
	{ tags: ['man_made=fuel_pump'], model: 'w_man_made_fuel_pump.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Charging_station
	{ tags: ['man_made=fuel_pump'], model: 'w_man_made_fuel_pump.glb', geometryType: 'area', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Charging_station 
	{ tags: ['amenity=post_box'], model: 'w_amenity_post_box.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Street lamp model for highway=street_lamp
    { tags: ['amenity=waste_basket'], model: 'w_amenity_waste_basket.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Bicycle parking model for amenity=bicycle_parking 
    { tags: ['barrier=bollard'], model: 'w_barrier_bollard.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for natural=tree    
	{ tags: ['emergency=defibrillator'], model: 'w_emergency_defibrillator.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  
	// Doors and entrances sit INTO a wall: the panel has to be flush with the
	// facade, so its thin axis (the panel normal) must end up PERPENDICULAR to
	// the wall model_orientation.js finds (`against: 'building'`). rotation[1]
	// is an OFFSET added to that wall bearing, and it depends on how each glb is
	// authored. At offset 0 the model's +X runs ALONG the wall, the same as a
	// line model repeated along a way (w_railway_rail.glb, 4.3 m long on X, lies
	// along the track at 0). So a panel thin along X needs PI/2 to turn its thin
	// axis across the facade, and a panel thin along Z needs 0. Pick the wrong
	// one and the panel stands across the wall it is set in.
	{ tags: ['door=hinged'], model: 'w_door_hinged.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },  // panel thin along X (0.20 m), 3 m wide on Z
	{ tags: ['door=sliding'], model: 'w_door_sliding.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },  // panel thin along X
	{ tags: ['door=revolving'], model: 'w_door_revolving.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },  // panel thin along X
	{ tags: ['door=yes'], model: 'w_door_yes.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // panel thin along Z (0.21 m)
	{ tags: ['entrance=garage'], model: 'w_entrance_garage.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },  // panel thin along X, 6 m wide on Z
	{ tags: ['entrance=yes'], model: 'w_entrance_yes.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },  // panel thin along X
	{ tags: ['highway=bus_stop'], model: 'w_highway_bus_stop.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Street lamp model for highway=street_lamp
    { tags: ['highway=elevator'], model: 'w_highway_elevator.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },
	{ tags: ['highway=elevator'], model: 'w_highway_elevator.glb', geometryType: 'area', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },
	{ tags: ['highway=speed_camera'], model: 'w_highway_speed_camera.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Street lamp model for highway=street_lamp
	{ tags: ['highway=steps'], model: 'w_highway_steps.glb', geometryType: 'line', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },
{ tags: ['highway=street_lamp', 'lamp_mount=straight_mast'], model: 'w_highway_street_lamp_straight_mast.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },
    
    { tags: ['highway=street_lamp'], model: 'w_highway_street_lamp.glb', geometryType: 'point', config: { scale: 0.4, heightOffset: 0.0, rotation: [0, Math.PI / 2, 0] } },  // Street lamp model for highway=street_lamp
    { tags: ['highway=traffic_signals', 'traffic_signals=cyclist_crossing'], model: 'w_highway_traffic_signals_cycle.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Traffic signals model for cyclist crossing
    { tags: ['highway=traffic_signals', 'traffic_signals=pedestrian_crossing'], model: 'w_highway_traffic_signals_pedestrian.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Traffic signals model for pedestrian crossing
    { tags: ['highway=traffic_signals'], model: 'w_highway_traffic_signals.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Traffic signals model for highway=traffic_signals
    { tags: ['man_made=pole'], model: 'w_man_made_pole.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for natural=tree
    // SeedThree tree species models (seedthree_*.glb, 1 m tall, scale is height in metres).
    { tags: ['species=Acer platanoides'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Acer platanoides
    { tags: ['species:en=Acer platanoides'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Acer platanoides
    { tags: ['taxon=Acer platanoides'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Acer platanoides
    { tags: ['species=Acer campestre'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Acer campestre
    { tags: ['species:en=Acer campestre'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Acer campestre
    { tags: ['taxon=Acer campestre'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Acer campestre
    { tags: ['species=Acer saccharum'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Acer saccharum
    { tags: ['species:en=Acer saccharum'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Acer saccharum
    { tags: ['taxon=Acer saccharum'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Acer saccharum
    { tags: ['species=Acer saccharinum'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Acer saccharinum
    { tags: ['species:en=Acer saccharinum'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Acer saccharinum
    { tags: ['taxon=Acer saccharinum'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Acer saccharinum
    { tags: ['species=Acer negundo'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Acer negundo
    { tags: ['species:en=Acer negundo'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Acer negundo
    { tags: ['taxon=Acer negundo'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Acer negundo
    { tags: ['species=Acer pseudoplatanus'], model: 'seedthree_sycamore_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Acer pseudoplatanus
    { tags: ['species:en=Acer pseudoplatanus'], model: 'seedthree_sycamore_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Acer pseudoplatanus
    { tags: ['taxon=Acer pseudoplatanus'], model: 'seedthree_sycamore_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Acer pseudoplatanus
    { tags: ['species=Acer rubrum'], model: 'seedthree_red_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Acer rubrum
    { tags: ['species:en=Acer rubrum'], model: 'seedthree_red_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Acer rubrum
    { tags: ['taxon=Acer rubrum'], model: 'seedthree_red_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Acer rubrum
    { tags: ['species=Quercus robur'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Quercus robur
    { tags: ['species:en=Quercus robur'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Quercus robur
    { tags: ['taxon=Quercus robur'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Quercus robur
    { tags: ['species=Quercus ilex'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Quercus ilex
    { tags: ['species:en=Quercus ilex'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Quercus ilex
    { tags: ['taxon=Quercus ilex'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Quercus ilex
    { tags: ['species=Quercus cerris'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Quercus cerris
    { tags: ['species:en=Quercus cerris'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Quercus cerris
    { tags: ['taxon=Quercus cerris'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Quercus cerris
    { tags: ['species=Quercus rubra'], model: 'seedthree_white_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Quercus rubra
    { tags: ['species:en=Quercus rubra'], model: 'seedthree_white_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Quercus rubra
    { tags: ['taxon=Quercus rubra'], model: 'seedthree_white_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Quercus rubra
    { tags: ['species=Quercus palustris'], model: 'seedthree_white_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Quercus palustris
    { tags: ['species:en=Quercus palustris'], model: 'seedthree_white_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Quercus palustris
    { tags: ['taxon=Quercus palustris'], model: 'seedthree_white_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Quercus palustris
    { tags: ['species=Tilia cordata'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Tilia cordata
    { tags: ['species:en=Tilia cordata'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Tilia cordata
    { tags: ['taxon=Tilia cordata'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Tilia cordata
    { tags: ['species=Tilia x europaea'], model: 'seedthree_common_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 20 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Tilia x europaea
    { tags: ['species:en=Tilia x europaea'], model: 'seedthree_common_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 20 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Tilia x europaea
    { tags: ['taxon=Tilia x europaea'], model: 'seedthree_common_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 20 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Tilia x europaea
    { tags: ['species=Tilia platyphyllos'], model: 'seedthree_common_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Tilia platyphyllos
    { tags: ['species:en=Tilia platyphyllos'], model: 'seedthree_common_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Tilia platyphyllos
    { tags: ['taxon=Tilia platyphyllos'], model: 'seedthree_common_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Tilia platyphyllos
    { tags: ['species=Tilia tomentosa'], model: 'seedthree_common_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Tilia tomentosa
    { tags: ['species:en=Tilia tomentosa'], model: 'seedthree_common_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Tilia tomentosa
    { tags: ['taxon=Tilia tomentosa'], model: 'seedthree_common_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Tilia tomentosa
    { tags: ['species=Aesculus hippocastanum'], model: 'seedthree_horse_chestnut.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Aesculus hippocastanum
    { tags: ['species:en=Aesculus hippocastanum'], model: 'seedthree_horse_chestnut.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Aesculus hippocastanum
    { tags: ['taxon=Aesculus hippocastanum'], model: 'seedthree_horse_chestnut.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Aesculus hippocastanum
    { tags: ['species=Aesculus x carnea'], model: 'seedthree_horse_chestnut.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Aesculus x carnea
    { tags: ['species:en=Aesculus x carnea'], model: 'seedthree_horse_chestnut.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Aesculus x carnea
    { tags: ['taxon=Aesculus x carnea'], model: 'seedthree_horse_chestnut.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Aesculus x carnea
    { tags: ['species=Platanus x hispanica'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Platanus x hispanica
    { tags: ['species:en=Platanus x hispanica'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Platanus x hispanica
    { tags: ['taxon=Platanus x hispanica'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Platanus x hispanica
    { tags: ['species=Platanus x acerifolia'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Platanus x acerifolia
    { tags: ['species:en=Platanus x acerifolia'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Platanus x acerifolia
    { tags: ['taxon=Platanus x acerifolia'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Platanus x acerifolia
    { tags: ['species=Platanus acerifolia'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Platanus acerifolia
    { tags: ['species:en=Platanus acerifolia'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Platanus acerifolia
    { tags: ['taxon=Platanus acerifolia'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Platanus acerifolia
    { tags: ['species=Platanus acerifolia x'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Platanus acerifolia x
    { tags: ['species:en=Platanus acerifolia x'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Platanus acerifolia x
    { tags: ['taxon=Platanus acerifolia x'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Platanus acerifolia x
    { tags: ['species=Platanus hispanica'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Platanus hispanica
    { tags: ['species:en=Platanus hispanica'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Platanus hispanica
    { tags: ['taxon=Platanus hispanica'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Platanus hispanica
    { tags: ['species=Platanus x hybrida'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Platanus x hybrida
    { tags: ['species:en=Platanus x hybrida'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Platanus x hybrida
    { tags: ['taxon=Platanus x hybrida'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Platanus x hybrida
    { tags: ['species=Platanus orientalis'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 20 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Platanus orientalis
    { tags: ['species:en=Platanus orientalis'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 20 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Platanus orientalis
    { tags: ['taxon=Platanus orientalis'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 20 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Platanus orientalis
    { tags: ['species=Fraxinus excelsior'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Fraxinus excelsior
    { tags: ['species:en=Fraxinus excelsior'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Fraxinus excelsior
    { tags: ['taxon=Fraxinus excelsior'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Fraxinus excelsior
    { tags: ['species=Fraxinus americana'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Fraxinus americana
    { tags: ['species:en=Fraxinus americana'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Fraxinus americana
    { tags: ['taxon=Fraxinus americana'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Fraxinus americana
    { tags: ['species=Fraxinus pennsylvanica'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Fraxinus pennsylvanica
    { tags: ['species:en=Fraxinus pennsylvanica'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Fraxinus pennsylvanica
    { tags: ['taxon=Fraxinus pennsylvanica'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Fraxinus pennsylvanica
    { tags: ['species=Fraxinus ornus'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Fraxinus ornus
    { tags: ['species:en=Fraxinus ornus'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Fraxinus ornus
    { tags: ['taxon=Fraxinus ornus'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Fraxinus ornus
    { tags: ['species=Fraxinus angustifolia'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Fraxinus angustifolia
    { tags: ['species:en=Fraxinus angustifolia'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Fraxinus angustifolia
    { tags: ['taxon=Fraxinus angustifolia'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Fraxinus angustifolia
    { tags: ['species=Olea europaea'], model: 'seedthree_olive.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 7 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Olea europaea
    { tags: ['species:en=Olea europaea'], model: 'seedthree_olive.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 7 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Olea europaea
    { tags: ['taxon=Olea europaea'], model: 'seedthree_olive.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 7 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Olea europaea
    { tags: ['species=Juglans regia'], model: 'seedthree_walnut.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Juglans regia
    { tags: ['species:en=Juglans regia'], model: 'seedthree_walnut.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Juglans regia
    { tags: ['taxon=Juglans regia'], model: 'seedthree_walnut.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Juglans regia
    { tags: ['species=Carpinus betulus'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Carpinus betulus
    { tags: ['species:en=Carpinus betulus'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Carpinus betulus
    { tags: ['taxon=Carpinus betulus'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Carpinus betulus
    { tags: ['species=Corylus colurna'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Corylus colurna
    { tags: ['species:en=Corylus colurna'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Corylus colurna
    { tags: ['taxon=Corylus colurna'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Corylus colurna
    { tags: ['species=Celtis australis'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Celtis australis
    { tags: ['species:en=Celtis australis'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Celtis australis
    { tags: ['taxon=Celtis australis'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Celtis australis
    { tags: ['species=Ulmus americana'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Ulmus americana
    { tags: ['species:en=Ulmus americana'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Ulmus americana
    { tags: ['taxon=Ulmus americana'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Ulmus americana
    { tags: ['species=Ulmus pumila'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Ulmus pumila
    { tags: ['species:en=Ulmus pumila'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Ulmus pumila
    { tags: ['taxon=Ulmus pumila'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Ulmus pumila
    { tags: ['species=Zelkova serrata'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Zelkova serrata
    { tags: ['species:en=Zelkova serrata'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Zelkova serrata
    { tags: ['taxon=Zelkova serrata'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Zelkova serrata
    { tags: ['species=Morus alba'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 9 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Morus alba
    { tags: ['species:en=Morus alba'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 9 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Morus alba
    { tags: ['taxon=Morus alba'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 9 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Morus alba
    { tags: ['species=Betula pendula'], model: 'seedthree_paper_birch.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Betula pendula
    { tags: ['species:en=Betula pendula'], model: 'seedthree_paper_birch.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Betula pendula
    { tags: ['taxon=Betula pendula'], model: 'seedthree_paper_birch.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Betula pendula
    { tags: ['species=Alnus glutinosa'], model: 'seedthree_paper_birch.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Alnus glutinosa
    { tags: ['species:en=Alnus glutinosa'], model: 'seedthree_paper_birch.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Alnus glutinosa
    { tags: ['taxon=Alnus glutinosa'], model: 'seedthree_paper_birch.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Alnus glutinosa
    { tags: ['species=Pinus mugo'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 4 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Pinus mugo
    { tags: ['species:en=Pinus mugo'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 4 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Pinus mugo
    { tags: ['taxon=Pinus mugo'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 4 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Pinus mugo
    { tags: ['species=Pinus pinea'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Pinus pinea
    { tags: ['species:en=Pinus pinea'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Pinus pinea
    { tags: ['taxon=Pinus pinea'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Pinus pinea
    { tags: ['species=Pinus sylvestris'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Pinus sylvestris
    { tags: ['species:en=Pinus sylvestris'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Pinus sylvestris
    { tags: ['taxon=Pinus sylvestris'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Pinus sylvestris
    { tags: ['species=Pinus nigra'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Pinus nigra
    { tags: ['species:en=Pinus nigra'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Pinus nigra
    { tags: ['taxon=Pinus nigra'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Pinus nigra
    { tags: ['species=Picea pungens'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Picea pungens
    { tags: ['species:en=Picea pungens'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Picea pungens
    { tags: ['taxon=Picea pungens'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Picea pungens
    { tags: ['species=Picea abies'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Picea abies
    { tags: ['species:en=Picea abies'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Picea abies
    { tags: ['taxon=Picea abies'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Picea abies
    { tags: ['species=Picea glauca'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Picea glauca
    { tags: ['species:en=Picea glauca'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Picea glauca
    { tags: ['taxon=Picea glauca'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Picea glauca
    { tags: ['species=Cedrus atlantica'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Cedrus atlantica
    { tags: ['species:en=Cedrus atlantica'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Cedrus atlantica
    { tags: ['taxon=Cedrus atlantica'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Cedrus atlantica
    { tags: ['species=Cedrus deodara'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Cedrus deodara
    { tags: ['species:en=Cedrus deodara'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Cedrus deodara
    { tags: ['taxon=Cedrus deodara'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Cedrus deodara
    { tags: ['species=Cupressus sempervirens'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Cupressus sempervirens
    { tags: ['species:en=Cupressus sempervirens'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Cupressus sempervirens
    { tags: ['taxon=Cupressus sempervirens'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Cupressus sempervirens
    { tags: ['species=Thuja occidentalis'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Thuja occidentalis
    { tags: ['species:en=Thuja occidentalis'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Thuja occidentalis
    { tags: ['taxon=Thuja occidentalis'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Thuja occidentalis
    { tags: ['species=Taxus baccata'], model: 'seedthree_common_juniper.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Taxus baccata
    { tags: ['species:en=Taxus baccata'], model: 'seedthree_common_juniper.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Taxus baccata
    { tags: ['taxon=Taxus baccata'], model: 'seedthree_common_juniper.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Taxus baccata
    { tags: ['species=Cocos nucifera'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Cocos nucifera
    { tags: ['species:en=Cocos nucifera'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Cocos nucifera
    { tags: ['taxon=Cocos nucifera'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Cocos nucifera
    { tags: ['species=Phoenix canariensis'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Phoenix canariensis
    { tags: ['species:en=Phoenix canariensis'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Phoenix canariensis
    { tags: ['taxon=Phoenix canariensis'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Phoenix canariensis
    { tags: ['species=Phoenix dactylifera'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Phoenix dactylifera
    { tags: ['species:en=Phoenix dactylifera'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Phoenix dactylifera
    { tags: ['taxon=Phoenix dactylifera'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Phoenix dactylifera
    { tags: ['species=Washingtonia robusta'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Washingtonia robusta
    { tags: ['species:en=Washingtonia robusta'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Washingtonia robusta
    { tags: ['taxon=Washingtonia robusta'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Washingtonia robusta
    { tags: ['species=Trachycarpus fortunei'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Trachycarpus fortunei
    { tags: ['species:en=Trachycarpus fortunei'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Trachycarpus fortunei
    { tags: ['taxon=Trachycarpus fortunei'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Trachycarpus fortunei
    { tags: ['species=Jubaea chilensis'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Jubaea chilensis
    { tags: ['species:en=Jubaea chilensis'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Jubaea chilensis
    { tags: ['taxon=Jubaea chilensis'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Jubaea chilensis
    { tags: ['species=Populus nigra'], model: 'seedthree_quaking_aspen.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Populus nigra
    { tags: ['species:en=Populus nigra'], model: 'seedthree_quaking_aspen.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Populus nigra
    { tags: ['taxon=Populus nigra'], model: 'seedthree_quaking_aspen.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Populus nigra
    { tags: ['species=Populus alba'], model: 'seedthree_quaking_aspen.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Populus alba
    { tags: ['species:en=Populus alba'], model: 'seedthree_quaking_aspen.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Populus alba
    { tags: ['taxon=Populus alba'], model: 'seedthree_quaking_aspen.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Populus alba
    { tags: ['species=Populus nigra italica'], model: 'seedthree_quaking_aspen.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Populus nigra italica
    { tags: ['species:en=Populus nigra italica'], model: 'seedthree_quaking_aspen.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Populus nigra italica
    { tags: ['taxon=Populus nigra italica'], model: 'seedthree_quaking_aspen.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Populus nigra italica
    { tags: ['species=Fagus sylvatica'], model: 'seedthree_american_beech.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Fagus sylvatica
    { tags: ['species:en=Fagus sylvatica'], model: 'seedthree_american_beech.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Fagus sylvatica
    { tags: ['taxon=Fagus sylvatica'], model: 'seedthree_american_beech.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Fagus sylvatica
    { tags: ['species=Prunus avium'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Prunus avium
    { tags: ['species:en=Prunus avium'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Prunus avium
    { tags: ['taxon=Prunus avium'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Prunus avium
    { tags: ['species=Prunus cerasifera'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 7 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Prunus cerasifera
    { tags: ['species:en=Prunus cerasifera'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 7 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Prunus cerasifera
    { tags: ['taxon=Prunus cerasifera'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 7 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Prunus cerasifera
    { tags: ['species=Prunus serrulata'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Prunus serrulata
    { tags: ['species:en=Prunus serrulata'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Prunus serrulata
    { tags: ['taxon=Prunus serrulata'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Prunus serrulata
    { tags: ['species=Prunus domestica'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 7 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Prunus domestica
    { tags: ['species:en=Prunus domestica'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 7 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Prunus domestica
    { tags: ['taxon=Prunus domestica'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 7 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Prunus domestica
    { tags: ['species=Cerasus x yedoensis'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Cerasus x yedoensis
    { tags: ['species:en=Cerasus x yedoensis'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Cerasus x yedoensis
    { tags: ['taxon=Cerasus x yedoensis'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Cerasus x yedoensis
    { tags: ['species=Pyrus calleryana'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Pyrus calleryana
    { tags: ['species:en=Pyrus calleryana'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Pyrus calleryana
    { tags: ['taxon=Pyrus calleryana'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Pyrus calleryana
    { tags: ['species=Malus domestica'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Malus domestica
    { tags: ['species:en=Malus domestica'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Malus domestica
    { tags: ['taxon=Malus domestica'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Malus domestica
    { tags: ['species=Sorbus intermedia'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Sorbus intermedia
    { tags: ['species:en=Sorbus intermedia'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Sorbus intermedia
    { tags: ['taxon=Sorbus intermedia'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Sorbus intermedia
    { tags: ['species=Sorbus aucuparia'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Sorbus aucuparia
    { tags: ['species:en=Sorbus aucuparia'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Sorbus aucuparia
    { tags: ['taxon=Sorbus aucuparia'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Sorbus aucuparia
    { tags: ['species=Sorbus aria'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Sorbus aria
    { tags: ['species:en=Sorbus aria'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Sorbus aria
    { tags: ['taxon=Sorbus aria'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Sorbus aria
    { tags: ['species=Ginkgo biloba'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Ginkgo biloba
    { tags: ['species:en=Ginkgo biloba'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Ginkgo biloba
    { tags: ['taxon=Ginkgo biloba'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Ginkgo biloba
    { tags: ['species=Liquidambar styraciflua'], model: 'seedthree_sweetgum.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Liquidambar styraciflua
    { tags: ['species:en=Liquidambar styraciflua'], model: 'seedthree_sweetgum.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Liquidambar styraciflua
    { tags: ['taxon=Liquidambar styraciflua'], model: 'seedthree_sweetgum.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Liquidambar styraciflua
    { tags: ['species=Liriodendron tulipifera'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 20 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Liriodendron tulipifera
    { tags: ['species:en=Liriodendron tulipifera'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 20 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Liriodendron tulipifera
    { tags: ['taxon=Liriodendron tulipifera'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 20 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Liriodendron tulipifera
    { tags: ['species=Styphnolobium japonicum'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Styphnolobium japonicum
    { tags: ['species:en=Styphnolobium japonicum'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Styphnolobium japonicum
    { tags: ['taxon=Styphnolobium japonicum'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Styphnolobium japonicum
    { tags: ['species=Sophora japonica'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Sophora japonica
    { tags: ['species:en=Sophora japonica'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Sophora japonica
    { tags: ['taxon=Sophora japonica'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Sophora japonica
    { tags: ['species=Robinia pseudoacacia'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Robinia pseudoacacia
    { tags: ['species:en=Robinia pseudoacacia'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Robinia pseudoacacia
    { tags: ['taxon=Robinia pseudoacacia'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Robinia pseudoacacia
    { tags: ['species=Gleditsia triacanthos'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Gleditsia triacanthos
    { tags: ['species:en=Gleditsia triacanthos'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Gleditsia triacanthos
    { tags: ['taxon=Gleditsia triacanthos'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Gleditsia triacanthos
    { tags: ['species=Ailanthus altissima'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Ailanthus altissima
    { tags: ['species:en=Ailanthus altissima'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Ailanthus altissima
    { tags: ['taxon=Ailanthus altissima'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Ailanthus altissima
    { tags: ['species=Melia azedarach'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Melia azedarach
    { tags: ['species:en=Melia azedarach'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Melia azedarach
    { tags: ['taxon=Melia azedarach'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Melia azedarach
    { tags: ['species=Adansonia grandidieri'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Adansonia grandidieri
    { tags: ['species:en=Adansonia grandidieri'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Adansonia grandidieri
    { tags: ['taxon=Adansonia grandidieri'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Adansonia grandidieri
    { tags: ['species=Bertholletia excelsa'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Bertholletia excelsa
    { tags: ['species:en=Bertholletia excelsa'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Bertholletia excelsa
    { tags: ['taxon=Bertholletia excelsa'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Bertholletia excelsa
    { tags: ['species=Camellia sinensis'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 4 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Camellia sinensis
    { tags: ['species:en=Camellia sinensis'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 4 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Camellia sinensis
    { tags: ['taxon=Camellia sinensis'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 4 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Camellia sinensis
    { tags: ['species=Castanea sativa'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Castanea sativa
    { tags: ['species:en=Castanea sativa'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Castanea sativa
    { tags: ['taxon=Castanea sativa'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Castanea sativa
    { tags: ['species=Salix alba'], model: 'seedthree_weeping_willow.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Salix alba
    { tags: ['species:en=Salix alba'], model: 'seedthree_weeping_willow.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Salix alba
    { tags: ['taxon=Salix alba'], model: 'seedthree_weeping_willow.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Salix alba
    { tags: ['species=Syringa reticulata'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Syringa reticulata
    { tags: ['species:en=Syringa reticulata'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Syringa reticulata
    { tags: ['taxon=Syringa reticulata'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Syringa reticulata
    { tags: ['species=Cercis siliquastrum'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Cercis siliquastrum
    { tags: ['species:en=Cercis siliquastrum'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Cercis siliquastrum
    { tags: ['taxon=Cercis siliquastrum'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Cercis siliquastrum
    { tags: ['species=Eucalyptus leucoxylon'], model: 'seedthree_weeping_willow.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Eucalyptus leucoxylon
    { tags: ['species:en=Eucalyptus leucoxylon'], model: 'seedthree_weeping_willow.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Eucalyptus leucoxylon
    { tags: ['taxon=Eucalyptus leucoxylon'], model: 'seedthree_weeping_willow.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Eucalyptus leucoxylon
    { tags: ['species=Eucalyptus camaldulensis'], model: 'seedthree_weeping_willow.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Eucalyptus camaldulensis
    { tags: ['species:en=Eucalyptus camaldulensis'], model: 'seedthree_weeping_willow.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Eucalyptus camaldulensis
    { tags: ['taxon=Eucalyptus camaldulensis'], model: 'seedthree_weeping_willow.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Eucalyptus camaldulensis
    { tags: ['species=Lagerstroemia indica'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 5 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Lagerstroemia indica
    { tags: ['species:en=Lagerstroemia indica'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 5 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Lagerstroemia indica
    { tags: ['taxon=Lagerstroemia indica'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 5 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Lagerstroemia indica
    { tags: ['species=Camphora officinarum'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Camphora officinarum
    { tags: ['species:en=Camphora officinarum'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Camphora officinarum
    { tags: ['taxon=Camphora officinarum'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Camphora officinarum
    { tags: ['species=Catalpa bignonioides'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Catalpa bignonioides
    { tags: ['species:en=Catalpa bignonioides'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Catalpa bignonioides
    { tags: ['taxon=Catalpa bignonioides'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Catalpa bignonioides
    { tags: ['species=Magnolia grandiflora'], model: 'seedthree_fig.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Magnolia grandiflora
    { tags: ['species:en=Magnolia grandiflora'], model: 'seedthree_fig.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Magnolia grandiflora
    { tags: ['taxon=Magnolia grandiflora'], model: 'seedthree_fig.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Magnolia grandiflora
    { tags: ['species=Koelreuteria paniculata'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Koelreuteria paniculata
    { tags: ['species:en=Koelreuteria paniculata'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Koelreuteria paniculata
    { tags: ['taxon=Koelreuteria paniculata'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Koelreuteria paniculata
    { tags: ['species=Crataegus monogyna'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Crataegus monogyna
    { tags: ['species:en=Crataegus monogyna'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Crataegus monogyna
    { tags: ['taxon=Crataegus monogyna'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Crataegus monogyna
    { tags: ['species=Citrus x aurantium'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 5 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species=Citrus x aurantium
    { tags: ['species:en=Citrus x aurantium'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 5 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for species:en=Citrus x aurantium
    { tags: ['taxon=Citrus x aurantium'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 5 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for taxon=Citrus x aurantium
    { tags: ['genus=Acer'], model: 'seedthree_norway_maple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Acer
    { tags: ['genus=Quercus'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Quercus
    { tags: ['genus=Tilia'], model: 'seedthree_common_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 20 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Tilia
    { tags: ['genus=Aesculus'], model: 'seedthree_horse_chestnut.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Aesculus
    { tags: ['genus=Platanus'], model: 'seedthree_london_plane.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Platanus
    { tags: ['genus=Fraxinus'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Fraxinus
    { tags: ['genus=Olea'], model: 'seedthree_olive.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 7 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Olea
    { tags: ['genus=Juglans'], model: 'seedthree_walnut.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Juglans
    { tags: ['genus=Carpinus'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Carpinus
    { tags: ['genus=Corylus'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Corylus
    { tags: ['genus=Celtis'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Celtis
    { tags: ['genus=Ulmus'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Ulmus
    { tags: ['genus=Zelkova'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Zelkova
    { tags: ['genus=Morus'], model: 'seedthree_small_leaved_lime.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Morus
    { tags: ['genus=Betula'], model: 'seedthree_paper_birch.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Betula
    { tags: ['genus=Alnus'], model: 'seedthree_paper_birch.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Alnus
    { tags: ['genus=Pinus'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Pinus
    { tags: ['genus=Picea'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Picea
    { tags: ['genus=Cedrus'], model: 'seedthree_pine.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Cedrus
    { tags: ['genus=Cupressus'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Cupressus
    { tags: ['genus=Thuja'], model: 'seedthree_douglas_fir.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 22 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Thuja
    { tags: ['genus=Taxus'], model: 'seedthree_common_juniper.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Taxus
    { tags: ['genus=Cocos'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Cocos
    { tags: ['genus=Phoenix'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Phoenix
    { tags: ['genus=Washingtonia'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Washingtonia
    { tags: ['genus=Trachycarpus'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Trachycarpus
    { tags: ['genus=Jubaea'], model: 'seedthree_date_palm.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Jubaea
    { tags: ['genus=Populus'], model: 'seedthree_quaking_aspen.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Populus
    { tags: ['genus=Fagus'], model: 'seedthree_american_beech.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Fagus
    { tags: ['genus=Prunus'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 9 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Prunus
    { tags: ['genus=Cerasus'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 9 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Cerasus
    { tags: ['genus=Ginkgo'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Ginkgo
    { tags: ['genus=Liquidambar'], model: 'seedthree_sweetgum.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Liquidambar
    { tags: ['genus=Liriodendron'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 20 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Liriodendron
    { tags: ['genus=Robinia'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Robinia
    { tags: ['genus=Gleditsia'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Gleditsia
    { tags: ['genus=Styphnolobium'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Styphnolobium
    { tags: ['genus=Sophora'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Sophora
    { tags: ['genus=Ailanthus'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Ailanthus
    { tags: ['genus=Melia'], model: 'seedthree_european_ash.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Melia
    { tags: ['genus=Adansonia'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Adansonia
    { tags: ['genus=Bertholletia'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 18 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Bertholletia
    { tags: ['genus=Pyrus'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Pyrus
    { tags: ['genus=Camellia'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 4 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Camellia
    { tags: ['genus=Castanea'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 16 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Castanea
    { tags: ['genus=Malus'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Malus
    { tags: ['genus=Sorbus'], model: 'seedthree_cherry.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 8 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Sorbus
    { tags: ['genus=Salix'], model: 'seedthree_weeping_willow.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Salix
    { tags: ['genus=Syringa'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Syringa
    { tags: ['genus=Cercis'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Cercis
    { tags: ['genus=Eucalyptus'], model: 'seedthree_weeping_willow.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 14 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Eucalyptus
    { tags: ['genus=Lagerstroemia'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 5 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Lagerstroemia
    { tags: ['genus=Camphora'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 15 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Camphora
    { tags: ['genus=Cinnamomum'], model: 'seedthree_english_oak.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Cinnamomum
    { tags: ['genus=Catalpa'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 12 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Catalpa
    { tags: ['genus=Magnolia'], model: 'seedthree_fig.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Magnolia
    { tags: ['genus=Koelreuteria'], model: 'seedthree_tulip_poplar.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 10 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Koelreuteria
    { tags: ['genus=Crataegus'], model: 'seedthree_flowering_dogwood.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Crataegus
    { tags: ['genus=Citrus'], model: 'seedthree_apple.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 5 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Citrus
    { tags: ['genus=Ficus'], model: 'seedthree_fig.glb', geometryType: 'point', config: { scale: { tag: 'height', type: 'number', default: 6 }, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for genus=Ficus
    	{ tags: ['natural=tree'], geojson: 'limit_molivent', model: 'w_natural_tree.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Street lamp model for highway=street_lamp
	{ tags: ['natural=tree', 'taxon=Arecaceae'], model: 'w_taxon_arecaceae.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for natural=tree
	{ tags: ['natural=tree'], model: 'w_natural_tree.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Tree model for natural=tree
    { tags: ['playground=slide'], model: 'w_playground_slide.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // slide
    { tags: ['playground=springy'], model: 'w_playground_spring.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // slide
    { tags: ['playground=swing'], model: 'w_playground_swing.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Could use forest model
	{ tags: ['power=pole'], model: 'w_power_pole.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // slide
	{ tags: ['power=tower'], model: 'w_power_tower.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // slide
{ tags: ['recycling:plastic=yes'], model: 'w_recycling_plastic_yes.glb', geometryType: 'point', config: { scale: 0.5, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Recycling container model for    
{ tags: ['recycling:plastic_packaging=yes'], model: 'w_recycling_plastic_yes.glb', geometryType: 'point', config: { scale: 0.5, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Recycling container model for    
{ tags: ['recycling:glass=yes'], model: 'w_recycling_glass_yes.glb', geometryType: 'point', config: { scale: 0.5, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Recycling container model for    
{ tags: ['recycling:glass_bottles=yes'], model: 'w_recycling_glass_yes.glb', geometryType: 'point', config: { scale: 0.5, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Recycling container model for    
{ tags: ['recycling:organic=yes'], model: 'w_recycling_organic_yes.glb', geometryType: 'point', config: { scale: 0.5, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Recycling container model for    
{ tags: ['recycling:waste=yes'], model: 'w_recycling_waste_yes.glb', geometryType: 'point', config: { scale: 0.5, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Recycling container model for    
{ tags: ['recycling:paper=yes'], model: 'w_recycling_paper_yes.glb', geometryType: 'point', config: { scale: 0.5, heightOffset: 0.0, rotation: [0, 0, 0] } },  // Recycling container model for    
      { tags: ['advertising=totem'], model: 'w_advertising_totem.glb', geometryType: 'area', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // slide
	  { tags: ['advertising=totem'], model: 'w_advertising_totem.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // slide
   { tags: ['vending=parking_tickets'], model: 'w_vending_parking_tickets.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // slide
    { tags: ['traffic_sign=ES:R2'], model: 'w_traffic_sign_ES_R2.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Could use forest model
    { tags: ['traffic_sign=ES:R101'], model: 'w_traffic_sign_ES_R101.gltf', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Could use forest model
        { tags: ['wikidata=Q575953'], model: 'ES_CAT_BCN_casa_batllo.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Casa Batlló
    { tags: ['wikidata=Q207870'], model: 'ES_CAT_BCN_casa_mila.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Casa Mila
    { tags: ['wikidata=Q1425790'], model: 'ES_CAT_BCN_hotel_arts.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Hotel Arts Barcelona model
    { tags: ['wikidata=Q336246'], model: 'ES_CAT_BCN_torre_glories.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Glories model
    { tags: ['wikidata=Q2689231'], model: 'ES_CAT_BCN_torre_mapfre.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Mapfre tower
    { tags: ['wikidata=Q48435'], model: 'ES_CAT_BCN_sagrada_familia.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Sagrada Familia Barcelona
    { tags: ['name=La Pedrera'], model: 'ES_CAT_BCN_casa_mila.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Casa Milà by name
    { tags: ['name=Casa Batlló'], model: 'ES_CAT_BCN_casa_batllo.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Casa Batlló by name
    { tags: ['name=Torre Mapfre'], model: 'ES_CAT_BCN_torre_mapfre.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Torre Mapfre by name
    //{ tags: ['recycling_type=container'], model: 'w_recycling_type_container.glb', geometryType: 'point', config: { scale: 4.0, heightOffset: 0.0, rotation: [30, 40, 50] } },  // Recycling container model for recycling_type=container 
   { tags: ['manhole=drain'], model: 'i_manhole_drain.jpg', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Manhole point models
      { tags: ['fire_hydrant:type=underground'], model: 'i_fire_hydrant_type_underground.jpg', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Manhole point models
    { tags: ['addr:housenumber'], model: null, geometryType: 'point', config: { scale: 1.0, heightOffset: 1.6, rotation: [0, 0, 0], isHouseNumberLabel: true } }, // Door-height address label (blue square, white number)
    //{ tags: ['barrier=kerb'], model: 'w_barrier_kerb.glb', geometryType: 'point', config: { scale: 1.0, heightOffset: 0.0, rotation: [0, 0, 0] } }, // Kerb repetitions
];

// The "area" option of a unique model: an entry may repeat the same tags with
// `geometryType: 'area'` (see man_made=fuel_pump, highway=elevator,
// advertising=totem below). Inside a matching polygon that model is drawn ONE
// time, at the centre of the area, instead of the repeated grid that
// area_repetition.js builds. Only these entries are kept here, so a point
// lookup never picks them by accident.
const uniqueAreaModelMappings = nodeModelMappings.filter(mapping =>
    mapping && mapping.geometryType === 'area');

/**
 * Check if a LineString is closed (first and last coordinates are the same)
 * @param {ol.geom.LineString|Array<Array<number>>} geometry - OpenLayers LineString geometry or coordinates array
 * @returns {boolean} True if the LineString is closed
 */
function isLineStringClosed(geometry) {
    let coordinates;
    if (geometry && geometry.getCoordinates) {
        // OpenLayers geometry object
        coordinates = geometry.getCoordinates();
    } else if (Array.isArray(geometry)) {
        // Direct coordinates array
        coordinates = geometry;
    } else {
        return false;
    }
    
    if (!coordinates || coordinates.length < 3) {
        return false; // Need at least 3 coordinates to form a closed shape
    }
    
    const first = coordinates[0];
    const last = coordinates[coordinates.length - 1];
    
    // Compare first and last coordinates with tolerance for floating point precision
    const tolerance = 1e-6;
    return Math.abs(first[0] - last[0]) < tolerance && Math.abs(first[1] - last[1]) < tolerance;
}

/**
 * Calculate the bearing (direction) of the way at a specific node index
 * @param {Array<Array<number>>} wayCoordinates - Array of [lon, lat] coordinates
 * @param {number} nodeIndex - Index of the node in the way coordinates
 * @returns {number} Bearing in radians (0 = north, clockwise)
 */
function calculateBearing(wayCoordinates, nodeIndex) {
    if (!wayCoordinates || wayCoordinates.length < 2 || nodeIndex < 0 || nodeIndex >= wayCoordinates.length) {
        return 0;
    }
    let dx, dy;
    if (nodeIndex === 0) {
        // Start of way: use direction to next node
        const curr = wayCoordinates[0];
        const next = wayCoordinates[1];
        dx = next[0] - curr[0];
        dy = next[1] - curr[1];
    } else if (nodeIndex === wayCoordinates.length - 1) {
        // End of way: use direction from previous node
        const prev = wayCoordinates[nodeIndex - 1];
        const curr = wayCoordinates[nodeIndex];
        dx = curr[0] - prev[0];
        dy = curr[1] - prev[1];
    } else {
        // Middle: average direction from prev to next
        const prev = wayCoordinates[nodeIndex - 1];
        const next = wayCoordinates[nodeIndex + 1];
        dx = next[0] - prev[0];
        dy = next[1] - prev[1];
    }
    return Math.atan2(dx, dy); // atan2(x, y) where x=east, y=north
}

/**
 * Work out the bearing a model should be rotated by, in radians.
 *
 * A LineString is oriented by its OWN way, as before. A point is oriented by
 * the street it stands in, resolved through the declarative rules in
 * model_orientation.js — that is where "turn toward the way" vs "run along
 * the way" vs "never turn" is decided.
 *
 * @returns {number|null} radians, or null for "no rotation"
 */
function resolveBearing(tags, wayCoordinates, nodeIndex, orientationContext) {
    // Backward compatibility: a caller that already worked out a bearing.
    if (!orientationContext && tags && tags._parentWayBearing !== undefined) {
        return tags._parentWayBearing;
    }
    if (wayCoordinates && nodeIndex !== null) {
        return calculateBearing(wayCoordinates, nodeIndex);
    }
    if (!orientationContext || !orientationContext.pointLonLat || !orientationContext.allFeatures) {
        return null;
    }
    if (!window.modelOrientation) return null;

    const rule = window.modelOrientation.resolveRule(tags);
    const found = window.modelOrientation.bearingFor(
        orientationContext.pointLonLat, orientationContext.allFeatures, {
            facing: rule.facing,
            against: rule.against,
            // The tags tell bearingFor whether the model stands on a storey,
            // and on which one: an indoor model turns along the walls and room
            // outlines of its own level (see model_orientation.js).
            tags: tags
        });
    return found ? found.bearing : null;
}

/**
 * Centre of an area's outline, in lon/lat.
 *
 * getFeatureLonLat() answers where a way NODE is. An area has no single node,
 * and its first node is only a corner, so the middle of the ring is the place
 * to look for the ways around it. The repeated last node of a closed ring is
 * skipped, so it does not pull the centre towards one corner.
 */
function getAreaCenterLonLat(wayCoordinates) {
    if (!Array.isArray(wayCoordinates) || !wayCoordinates.length) return null;
    const coords = isLineStringClosed(wayCoordinates) ? wayCoordinates.slice(0, -1) : wayCoordinates;
    if (!coords.length) return null;
    let x = 0, y = 0;
    coords.forEach(coord => { x += coord[0]; y += coord[1]; });
    return [x / coords.length, y / coords.length];
}

/**
 * Bearing for a model that stands on an AREA.
 *
 * A closed way has no travel direction: its nodes only say where the thing
 * stands, not which way it serves. Taking the bearing of its middle node gave
 * the fuel pump at Galp (vng_c246_menendez_pelayo) a heading of its own 2 m
 * rectangle — about 90 degrees away from the service lane it stands on, so the
 * pump pointed north.
 *
 * An area therefore takes its heading from the ways AROUND it, through the
 * same rules in model_orientation.js that a point uses. The old outline
 * bearing stays as the fallback for callers that pass no features to look at.
 */
function resolveAreaBearing(tags, wayCoordinates, nodeIndex, orientationContext) {
    // A wall or a room outline that carries a model keeps its OWN heading: its
    // longest edge is the line of the thing itself, and the ways around it are
    // other rooms. Everything else is placed beside geometry, never on it.
    // A room or a wall that carries its own model takes the line of its own
    // outline (its longest edge), not the room beside it. A Polygon has no way
    // coordinates, so its outer ring arrives in the context as areaOutline.
    const outline = wayCoordinates ||
        (orientationContext && orientationContext.areaOutline) || null;
    if (outline && window.modelOrientation &&
        window.modelOrientation.isIndoorWayTags &&
        window.modelOrientation.isIndoorWayTags(tags)) {
        const own = window.modelOrientation.outlineBearing
            ? window.modelOrientation.outlineBearing(outline) : null;
        if (own !== null) return own;
        return resolveBearing(tags, wayCoordinates, nodeIndex, null);
    }
    if (orientationContext && orientationContext.pointLonLat &&
        orientationContext.allFeatures && orientationContext.allFeatures.length &&
        window.modelOrientation) {
        const rule = window.modelOrientation.resolveRule(tags);
        const found = window.modelOrientation.bearingFor(
            orientationContext.pointLonLat, orientationContext.allFeatures, {
                facing: rule.facing,
                against: rule.against,
                tags: tags
            });
        if (found) return found.bearing;
    }
    return resolveBearing(tags, wayCoordinates, nodeIndex, orientationContext);
}

/**
 * Adjust model config based on direction tags
 * @param {object} config - Original config object
 * @param {object} tags - OSM tags
 * @param {number|null} bearing - Bearing of the way at the node in radians, or null if not available
 * @returns {object} Adjusted config
 */
function adjustConfigForDirection(config, tags, bearing) {
    const resolvedConfig = resolveConfig(config, tags);
    const adjustedConfig = {
        ...resolvedConfig,
        rotation: Array.isArray(resolvedConfig.rotation)
            ? resolvedConfig.rotation.slice()
            : [0, 0, 0]
    };
    // Use bearing from parameter, or from parent way, or default to 0
    const baseBearing = bearing !== null ? bearing : 
                       (tags._parentWayBearing !== undefined ? tags._parentWayBearing : 0);

    // rotation[1] as AUTHORED in the mapping is a constant OFFSET, added to the
    // bearing instead of being overwritten by it. A glTF has its own idea of
    // which way the model faces (forward may be +X, -Z, +Y...), so a model can
    // come out 90 or 180 degrees out. Set rotation: [0, Math.PI/2, 0] on that
    // mapping to correct it without touching any orientation code.
    const offset = adjustedConfig.rotation[1] || 0;
    adjustedConfig.rotation[1] = -baseBearing + offset;
    
    // Check for orientation tag (degrees) first, then direction tag.
    //
    // The three logs that used to sit here were UNCONDITIONAL and this function
    // runs once per mapped feature (twice over its config), so a city-sized
    // GeoJSON overlay produced several thousand multi-argument console.log
    // calls, each holding a live `tags` object. That is expensive while the
    // DevTools console is open, blocks GC of those tag objects, and drowned
    // every useful message. Resolved per call so ?debug can turn it back on.
    const logDirection = !!(window.globalDebugConfig && window.globalDebugConfig.models &&
        window.globalDebugConfig.models.logDirection);

    const orientation = tags['orientation'];
    if (logDirection) console.log(`🧭 adjustConfigForDirection: Processing orientation tag: "${orientation}" for tags:`, tags);
    if (orientation && !isNaN(parseFloat(orientation))) {
        // Convert orientation from degrees to radians and apply to Y-axis (heading)
        // Orientation: 0° = north, 90° = east, 180° = south, 270° = west
        const orientationRadians = parseFloat(orientation) * Math.PI / 180;
        adjustedConfig.rotation[1] = -orientationRadians + offset; // Negative for correct orientation
        if (logDirection) console.log(`🧭 Applied orientation ${orientation}° (${orientationRadians.toFixed(3)} rad) to rotation[1]: ${adjustedConfig.rotation[1].toFixed(3)}`);
        return adjustedConfig;
    }

    const direction = tags['direction'] || tags['traffic_signals:direction'];
    if (logDirection) console.log(`🧭 adjustConfigForDirection: Processing direction tag: "${direction}" for tags:`, tags);
    
    // Check if direction is a numeric degree value (like "116", "168")
    if (direction && !isNaN(parseFloat(direction))) {
        // Convert direction from degrees to radians and apply to Y-axis (heading)
        // Direction: 0° = north, 90° = east, 180° = south, 270° = west
        const directionRadians = parseFloat(direction) * Math.PI / 180;
        adjustedConfig.rotation[1] = -directionRadians + offset; // Negative for correct orientation
        if (logDirection) console.log(`🧭 Applied direction ${direction}° (${directionRadians.toFixed(3)} rad) to rotation[1]: ${adjustedConfig.rotation[1].toFixed(3)}`);
        return adjustedConfig;
    }
    
    if (!direction) return adjustedConfig; // No direction tag, keep base bearing
    switch (direction) {
        case 'forward':
            // No additional rotation
            break;
        case 'backward':
            adjustedConfig.rotation[1] += Math.PI; // Add 180 degrees
            break;
        case 'left':
            adjustedConfig.rotation[1] += Math.PI / 2; // Add 90 degrees
            break;
        case 'right':
            adjustedConfig.rotation[1] -= Math.PI / 2; // Subtract 90 degrees
            break;
        case 'all':
            // No additional rotation for all
            break;
        default:
            console.warn(`Unknown direction value: ${direction}`);
            break;
    }
    return adjustedConfig;
}

/**
 * Resolve tag references anywhere in a configuration object.
 *
 * Use { tag: 'height', default: 1 } for a numeric value from an OSM tag.
 * The default is used when the tag is absent or cannot be converted.
 * Optional types are 'number', 'string', 'boolean', and 'json'.
 */
function resolveConfig(config, tags) {
    function resolveValue(value) {
        if (Array.isArray(value)) {
            return value.map(resolveValue);
        }
        if (!value || typeof value !== 'object') {
            return value;
        }

        const keys = Object.keys(value);
        const isTagReference = typeof value.tag === 'string' &&
            keys.every(key => ['tag', 'default', 'type'].includes(key));
        if (isTagReference) {
            const hasDefault = Object.prototype.hasOwnProperty.call(value, 'default');
            const rawValue = tags && Object.prototype.hasOwnProperty.call(tags, value.tag)
                ? tags[value.tag]
                : undefined;
            if (rawValue === undefined || rawValue === null || rawValue === '') {
                return hasDefault ? resolveValue(value.default) : undefined;
            }

            let resolvedValue = rawValue;
            switch (value.type) {
                case 'number': {
                    const number = typeof rawValue === 'number'
                        ? rawValue
                        : Number.parseFloat(String(rawValue).trim());
                    resolvedValue = Number.isFinite(number) ? number : undefined;
                    break;
                }
                case 'string':
                    resolvedValue = String(rawValue);
                    break;
                case 'boolean': {
                    const normalized = String(rawValue).trim().toLowerCase();
                    if (['true', 'yes', '1'].includes(normalized)) resolvedValue = true;
                    else if (['false', 'no', '0'].includes(normalized)) resolvedValue = false;
                    else resolvedValue = undefined;
                    break;
                }
                case 'json':
                    try {
                        resolvedValue = JSON.parse(String(rawValue));
                    } catch (error) {
                        console.warn(`Could not parse tag "${value.tag}" as JSON:`, error);
                        resolvedValue = undefined;
                    }
                    break;
                default: {
                    const number = typeof rawValue === 'number'
                        ? rawValue
                        : Number(String(rawValue).trim());
                    resolvedValue = Number.isFinite(number) ? number : rawValue;
                    break;
                }
            }
            return resolvedValue === undefined && hasDefault
                ? resolveValue(value.default)
                : resolvedValue;
        }

        const resolvedObject = {};
        for (const [key, nestedValue] of Object.entries(value)) {
            const resolvedNestedValue = resolveValue(nestedValue);
            if (resolvedNestedValue !== undefined) {
                resolvedObject[key] = resolvedNestedValue;
            }
        }
        return resolvedObject;
    }

    // Preserve repetition-level scalar settings that live alongside `config`.
    // These are non-recursive leaf values (numbers/strings/booleans) so they
    // survive resolveValue unchanged, but we keep them here for clarity.
    const LEAF_KEYS = ['textureRepeatCount', 'textureRotationOffsetDegrees',
                       'render_order', 'spacing', 'maxModels'];
    const out = resolveValue(config);
    for (const key of LEAF_KEYS) {
        if (config && Object.prototype.hasOwnProperty.call(config, key)) {
            out[key] = config[key];
        }
    }
    return out;
}

/**
 * Get the model mapping for a given set of OSM tags and geometry type
 * @param {object} tags - Object with OSM key-value pairs
 * @param {Array<Array<number>>|null} wayCoordinates - Array of [lon, lat] coordinates of the way, or null
 * @param {number|null} nodeIndex - Index of the node in the way coordinates, or null
 * @param {string} geometryType - The geometry type ('point', 'line', 'area')
 * @param {{pointLonLat?:Array<number>, allFeatures?:Array}} [orientationContext] - where a POINT
 *        feature sits, so it can be turned to face (or run along) the right
 *        way. Which way, and whether it turns at all, comes from the
 *        declarative rules in model_orientation.js.
 * @returns {object|null} Mapping object {tags, model, geometryType, config} or null if no mapping exists
 */
let mappingIndexes = new WeakMap();

function buildMappingIndex(mappings) {
    const index = new Map();
    mappings.forEach((mapping, order) => {
        // A tag written without "=" (`conveying`) means "the key exists", the
        // same rule model_orientation.js tagsMatch uses, so it indexes as a
        // wildcard instead of under the value `undefined`.
        const parts = String(mapping.tags[0]).split('=');
        const key = parts[0];
        const value = parts.length > 1 ? parts[1] : '*';
        let byValue = index.get(key);
        if (!byValue) {
            byValue = new Map();
            index.set(key, byValue);
        }
        let bucket = byValue.get(value);
        if (!bucket) {
            bucket = [];
            byValue.set(value, bucket);
        }
        bucket.push({ order, mapping });
    });
    return index;
}

// ---------------------------------------------------------------------------
// Zone overrides: a mapping may name a GeoJSON it only applies inside of.
//
//   { tags: ['amenity=bench'], model: 'w_amenity_bench.gltf' }                       // default
//   { tags: ['amenity=bench'], geojson: 'limit_molivent', model: 'bench_zone.glb' }  // inside that polygon
//
// The name is a file in src/ ("limit_molivent", "limit_molivent.geojson" or the
// full "src/limit_molivent.geojson"); an array of names is accepted too. Inside
// the polygon the entry with `geojson` wins; outside it, or for any tag it does
// not cover, the entry without `geojson` is used. A file that cannot be loaded
// is only a warning: its entries never apply.
//
// Containment is OpenLayers' own point-in-polygon, on the geometry parsed from
// the file, so no custom polygon math is needed.
// ---------------------------------------------------------------------------
const zoneGeojsonGeometries = new Map(); // file -> ol polygon geometries ([] when failed)
const zoneGeojsonPending = new Set();
let zoneGeojsonScanDone = false;

/** "limit_molivent", "limit_molivent.geojson" or "src/limit_molivent.geojson" -> file path. */
function zoneGeojsonFile(name) {
    if (typeof name !== 'string' || !name.trim()) return null;
    let file = name.trim().replace(/^\.\//, '');
    if (!/\.geojson$/i.test(file)) file += '.geojson';
    if (file.indexOf('/') === -1) file = 'src/' + file;
    return file;
}

/** GeoJSON files this mapping is limited to; [] means it always applies. */
function mappingZoneGeojsons(mapping) {
    if (!mapping || !mapping.geojson) return [];
    const names = Array.isArray(mapping.geojson) ? mapping.geojson : [mapping.geojson];
    return names.map(zoneGeojsonFile).filter(Boolean);
}

function loadZoneGeojson(file) {
    if (!file || zoneGeojsonGeometries.has(file) || zoneGeojsonPending.has(file)) return;
    zoneGeojsonPending.add(file);
    Promise.resolve()
        .then(() => {
            if (typeof ol === 'undefined' || !ol.format || typeof fetch !== 'function') {
                throw new Error('OpenLayers or fetch is not available');
            }
            return fetch(file).then(response => {
                if (!response.ok) throw new Error('HTTP ' + response.status);
                return response.json();
            });
        })
        .then(geojson => {
            const format = new ol.format.GeoJSON();
            const geometries = geojson && (geojson.type === 'FeatureCollection' || geojson.type === 'Feature')
                ? format.readFeatures(geojson).map(feature => feature.getGeometry())
                : [format.readGeometry(geojson)];
            const polygons = geometries.filter(geometry => geometry && (
                geometry.getType() === 'Polygon' || geometry.getType() === 'MultiPolygon'));
            if (!polygons.length) throw new Error('no polygon geometry');
            zoneGeojsonGeometries.set(file, polygons);
        })
        .catch(error => {
            zoneGeojsonGeometries.set(file, []);
            console.warn(`🗺️ Zone geojson "${file}" not loaded, its model entries are ignored and the default configuration is used`, error);
        })
        .then(() => zoneGeojsonPending.delete(file));
}

/** Load every geojson named by a mapping, once the three mapping lists exist. */
function loadZoneGeojsons() {
    if (zoneGeojsonScanDone) return;
    const sources = [nodeModelMappings];
    if (window.lineRepetition && window.lineRepetition.getModelMappings) {
        sources.push(window.lineRepetition.getModelMappings());
    }
    if (window.areaRepetition && window.areaRepetition.areaRepetitionConfigs) {
        sources.push(window.areaRepetition.areaRepetitionConfigs);
    }
    if (sources.length < 3) return; // line/area modules still loading
    zoneGeojsonScanDone = true;
    sources.forEach(mappings => (mappings || []).forEach(mapping =>
        mappingZoneGeojsons(mapping).forEach(loadZoneGeojson)));
}

/** True when the [lon, lat] point is inside the named zone geojson. */
function isInsideZoneGeojson(fileOrName, lonLat) {
    loadZoneGeojsons();
    const file = zoneGeojsonFile(fileOrName);
    if (!file || !lonLat) return false;
    const geometries = zoneGeojsonGeometries.get(file);
    if (!geometries) {
        loadZoneGeojson(file);
        return false;
    }
    return geometries.some(geometry => {
        try { return geometry.intersectsCoordinate(lonLat); } catch (e) { return false; }
    });
}

/** Where a feature sits, in lon/lat: the point itself, or the way node handled now. */
function getFeatureLonLat(wayCoordinates, nodeIndex, orientationContext) {
    if (orientationContext && Array.isArray(orientationContext.pointLonLat)) {
        return orientationContext.pointLonLat;
    }
    if (Array.isArray(wayCoordinates) && wayCoordinates.length) {
        const index = Number.isInteger(nodeIndex) && nodeIndex >= 0 && nodeIndex < wayCoordinates.length
            ? nodeIndex
            : 0;
        return wayCoordinates[index];
    }
    return null;
}

function findTagMapping(mappings, tags, lonLat = null, areaPrefixFallback = false, onlyGeometryType = null) {
    if (!Array.isArray(mappings) || !tags || typeof tags !== 'object') return null;
    loadZoneGeojsons();

    let index = mappingIndexes.get(mappings);
    if (!index) {
        index = buildMappingIndex(mappings);
        mappingIndexes.set(mappings, index);
    }

    const candidates = [];
    index.forEach((byValue, key) => {
        let tagValue = tags[key];
        if (tagValue === undefined && areaPrefixFallback && key.startsWith('area:') && tags.area === 'yes') {
            tagValue = tags[key.slice(5)];
        }
        const bucket = byValue.get(tagValue);
        if (bucket) candidates.push(...bucket);
        const wildcardBucket = byValue.get('*');
        if (wildcardBucket) candidates.push(...wildcardBucket);
    });
    candidates.sort((a, b) => a.order - b.order);
    // A list can hold entries for more than one geometry (models.js holds the
    // point models and their optional area copies), so keep only the geometry
    // the caller asked for.
    const usable = onlyGeometryType
        ? candidates.filter(candidate =>
            (candidate.mapping.geometryType || 'point') === onlyGeometryType)
        : candidates;

    const matchesTags = (mapping) => mapping.tags.every(tag => {
        const parts = String(tag).split('=');
        const key = parts[0];
        // No "=" (`conveying`, `addr:housenumber`): the key must be present,
        // whatever its value. `undefined === undefined` used to make those
        // entries match every feature that did NOT have the key, so
        // highway=steps alone picked up the conveying (escalator) model.
        const hasValue = parts.length > 1;
        const value = hasValue ? parts[1] : null;
        let tagValue = tags[key];
        if (tagValue === undefined && areaPrefixFallback && key.startsWith('area:') && tags.area === 'yes') {
            tagValue = tags[key.slice(5)];
        }
        return !hasValue || value === '*' ? tagValue !== undefined : tagValue === value;
    });

    // A `geojson` entry is active only inside its polygon; it is checked first
    // so it wins there. Entries without `geojson` stay the default everywhere.
    for (const candidate of usable) {
        const files = mappingZoneGeojsons(candidate.mapping);
        if (!files.length) continue;
        if (files.some(file => isInsideZoneGeojson(file, lonLat)) && matchesTags(candidate.mapping)) {
            return candidate.mapping;
        }
    }
    for (const candidate of usable) {
        if (mappingZoneGeojsons(candidate.mapping).length) continue;
        if (matchesTags(candidate.mapping)) return candidate.mapping;
    }
    return null;
}

function invalidateMappingIndex() {
    mappingIndexes = new WeakMap();
}

function getMappingIndexStats() {
    let index = mappingIndexes.get(nodeModelMappings);
    if (!index) {
        index = buildMappingIndex(nodeModelMappings);
        mappingIndexes.set(nodeModelMappings, index);
    }
    return { point: { firstTagKeys: index.size, mappings: nodeModelMappings.length } };
}

function getConfiguredModels() {
    const mappings = nodeModelMappings.slice();
    if (window.lineRepetition && window.lineRepetition.getModelMappings) {
        mappings.push(...window.lineRepetition.getModelMappings());
    }
    if (window.areaRepetition && window.areaRepetition.areaRepetitionConfigs) {
        mappings.push(...window.areaRepetition.areaRepetitionConfigs);
    }
    return Array.from(new Set(mappings.map(mapping => mapping.model).filter(Boolean)));
}

function getModelForTags(tags, wayCoordinates = null, nodeIndex = null, geometryType = 'point', orientationContext = null) {
    if (geometryType === 'area') {
        // The "area" option of a unique model comes first: an entry here that
        // repeats the tags with `geometryType: 'area'` wins over the repetition
        // configs for the same tags.
        const uniqueAreaMapping = findTagMapping(
            uniqueAreaModelMappings, tags, getFeatureLonLat(wayCoordinates, nodeIndex, orientationContext)
        );
        if (uniqueAreaMapping) {
            const areaBearing = resolveAreaBearing(tags, wayCoordinates, nodeIndex, orientationContext);
            const resolvedAreaMapping = resolveConfig(uniqueAreaMapping, tags);
            return {
                ...resolvedAreaMapping,
                // Reported as a point on purpose: the caller then only stores
                // the model on the area feature, and model_renderer places that
                // one model at the centre of the polygon. Reported as 'area' it
                // would be filled with a repetition grid instead.
                geometryType: 'point',
                uniqueArea: true,
                config: adjustConfigForDirection(resolvedAreaMapping.config, tags, areaBearing)
            };
        }
        return window.areaRepetition && window.areaRepetition.getModelForTags
            ? window.areaRepetition.getModelForTags(tags, wayCoordinates, nodeIndex, orientationContext)
            : null;
    }
    if (geometryType === 'line') {
        return window.lineRepetition && window.lineRepetition.getModelForTags
            ? window.lineRepetition.getModelForTags(tags, wayCoordinates, nodeIndex, orientationContext)
            : null;
    }

    const lonLat = getFeatureLonLat(wayCoordinates, nodeIndex, orientationContext);
    // 'point' keeps the area copies out of a point result.
    const mapping = findTagMapping(nodeModelMappings, tags, lonLat, false, 'point');
    if (!mapping) return null;
    const bearing = resolveBearing(tags, wayCoordinates, nodeIndex, orientationContext);
    const resolvedMapping = resolveConfig(mapping, tags);
    return {
        ...resolvedMapping,
        geometryType: 'point',
        config: adjustConfigForDirection(resolvedMapping.config, tags, bearing)
    };
}

// Auto-fit GLB models to area cells using their real-world dimensions.
const glbAABB = {};
glbAABB['ES_CAT_BCN_casa_batllo.glb'] = {x:41.8753, y:37.9088, z:0.6475};
glbAABB['ES_CAT_BCN_casa_mila.glb'] = {x:1.2899, y:1.9528, z:0.5382};
glbAABB['ES_CAT_BCN_hotel_arts.glb'] = {x:6.7882, y:6.7882, z:15.4000};
glbAABB['ES_CAT_BCN_sagrada_familia.glb'] = {x:6.7297, y:17.2477, z:27.9168};
glbAABB['ES_CAT_BCN_torre_glories.glb'] = {x:35.8430, y:36.4033, z:140.4821};
glbAABB['ES_CAT_BCN_torre_mapfre.glb'] = {x:2.8284, y:2.8284, z:1.5000};
glbAABB['Untitled.glb'] = {x:0.2389, y:0.3793, z:2.8922};
glbAABB['w_amenity_bicycle_parking.glb'] = {x:2.4740, y:0.6693, z:0.0043};
glbAABB['w_amenity_charging_station.glb'] = {x:0.6000, y:1.8000, z:1.6000};
glbAABB['w_amenity_post_box.glb'] = {x:0.8580, y:0.8555, z:1.4732};
glbAABB['w_amenity_waste_basket.glb'] = {x:33.0065, y:25.6943, z:63.2074};
glbAABB['w_barrier_fence_type_railing.glb'] = {x:0.0200, y:1.0000, z:0.0200};
glbAABB['w_barrier_guard_rail.glb'] = {x:1.5674, y:4.9027, z:11.7831};
glbAABB['w_barrier_guard_rail_bridge.glb'] = {x:0.1328, y:0.9110, z:1.8960};
glbAABB['w_barrier_kerb.glb'] = {x:0.2634, y:0.1242, z:0.2920};
glbAABB['w_barrier_wall.glb'] = {x:0.1740, y:1.0934, z:0.9883};
glbAABB['w_barrier_wall_material_brick.glb'] = {x:0.1740, y:1.0934, z:0.9883};
glbAABB['w_highway_bus_stop.glb'] = {x:0.2000, y:4.0000, z:0.2000};
glbAABB['w_highway_bus_stop2.glb'] = {x:0.4723, y:0.0894, z:0.6427};
glbAABB['w_highway_speed_camera.glb'] = {x:1.0000, y:2.0000, z:1.0000};
glbAABB['w_highway_steps.glb'] = {x:1.2000, y:0.4000, z:0.4000};
glbAABB['w_highway_steps_short.glb'] = {x:0.2000, y:0.4016, z:0.4000};
glbAABB['w_highway_street_lamp.glb'] = {x:1.2748, y:1.2748, z:8.7869};
glbAABB['w_highway_street_lamp_straight_mast.glb'] = {x:0.3398, y:0.1351, z:0.0563};
glbAABB['w_highway_traffic_signals.glb'] = {x:3.4685, y:0.2567, z:8.9881};
glbAABB['w_highway_traffic_signals_cycle.glb'] = {x:0.2389, y:0.3793, z:2.6556};
glbAABB['w_highway_traffic_signals_exp.glb'] = {x:3.2000, y:8.0400, z:1.2400};
glbAABB['w_highway_traffic_signals_n_pedestrian.glb'] = {x:0.4744, y:0.5014, z:2.8922};
glbAABB['w_highway_traffic_signals_pedestrian.glb'] = {x:0.4657, y:0.3435, z:2.5084};
glbAABB['w_highway_traffic_signals_pedestrian_cycle.glb'] = {x:0.4744, y:0.5014, z:2.6556};
glbAABB['w_man_made_pole.glb'] = {x:0.0595, y:2.0000, z:0.0464};
glbAABB['w_natural_tree.glb'] = {x:2.9317, y:2.8009, z:3.5888};
glbAABB['w_playground_slide.glb'] = {x:464.5669, y:464.5670, z:814.9606};
glbAABB['w_playground_swing.glb'] = {x:2.2986, y:2.3097, z:3.7755};
glbAABB['w_railway_rail - copia.glb'] = {x:0.0031, y:0.0357, z:0.0003};
glbAABB['w_railway_rail.glb'] = {x:0.0031, y:0.0130, z:0.0003};
glbAABB['w_recycling_glass_yes.glb'] = {x:2.7400, y:3.3200, z:2.7400};
glbAABB['w_recycling_organic_yes.glb'] = {x:2.7400, y:3.3200, z:2.7400};
glbAABB['w_recycling_paper_yes.glb'] = {x:3.7600, y:3.3200, z:2.7400};
glbAABB['w_recycling_plastic_yes.glb'] = {x:3.7600, y:3.3200, z:2.7400};
glbAABB['w_recycling_type_container.glb'] = {x:4869.6500, y:12641.6503, z:1716.3513};
glbAABB['w_recycling_waste_yes.glb'] = {x:3.7600, y:3.3200, z:2.7400};
glbAABB['w_stroke_dashed.glb'] = {x:0.9129, y:0.0097, z:0.1518};
glbAABB['w_stroke_solid.glb'] = {x:0.9129, y:0.0097, z:0.1518};
glbAABB['w_traffic_sign_ES_R2.glb'] = {x:0.5372, y:0.0832, z:0.5119};
glbAABB['w_vending_parking_tickets.glb'] = {x:0.6737, y:1.7358, z:0.7008};

// Real height (+Y of the glb) of the door and entrance panels, measured from
// the shipped files with their node transforms applied. Only models whose
// authored size does not fit a building storey need an entry: these panels
// are 4.0-4.5 m tall while an indoor room is 2.7 m high, so a door on level 2
// reached 10 m and stood through the slab of level 3. An unknown model returns
// null and is left at its authored size.
const modelHeights = {
    'w_door_hinged.glb': 4.00,
    'w_door_sliding.glb': 4.40,
    'w_door_revolving.glb': 4.48,
    'w_door_yes.glb': 4.00,
    'w_entrance_garage.glb': 4.00,
    'w_entrance_yes.glb': 4.00
};

/** Height of a point model in metres (+Y of the glb), or null when unknown. */
function getModelHeight(filename) {
    const height = modelHeights[filename];
    return typeof height === 'number' && height > 0 ? height : null;
}

/**
 * Get the largest real-world dimension of a GLB model in meters.
 * Uses pre-computed mesh bounds × node scale from the GLB file.
 * Returns null if the model is not in the lookup table.
 */
function getModelMaxDimension(filename) {
    const info = glbAABB[filename];
    if (!info) return null;
    return Math.max(info.x || 0, info.y || 0, info.z || 0);
}
window.models = {
    nodeModelMappings,
    modelMappings: nodeModelMappings,
    getFeatureLonLat,
    getAreaCenterLonLat,
    mappingZoneGeojsons,
    isInsideZoneGeojson,
    loadZoneGeojsons,
    getModelForTags,
    findTagMapping,
    invalidateMappingIndex,
    getMappingIndexStats,
    getConfiguredModels,
    resolveConfig,
    adjustConfigForDirection,
    resolveBearing,
    resolveAreaBearing,
    calculateBearing,
    isLineStringClosed,
    getModelMaxDimension,
    getModelHeight
};

// Start the zone geojson loads once the other mapping lists exist; features
// rendered before a file arrives use the default configuration until then.
if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('load', loadZoneGeojsons);
}
setTimeout(loadZoneGeojsons, 0);

console.log('models.js loaded. Point model mappings:', nodeModelMappings.length);