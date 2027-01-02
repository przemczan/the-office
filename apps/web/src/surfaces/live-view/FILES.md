# Files of `apps/web/src/surfaces/live-view`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `figure-hit.ts`: FigureHitBox, FigureAnchor, NAMEPLATE_BELOW_FEET, figureAt, figureAnchor
- `floor-plan.ts`: AISLE_ROW, DESK_GROUPS, groupOf, PodShape, podShapeFor, layoutOffice, deskOf, placeDesk, addHire, letGo, deskSpot, pushedInSpot, consultSpot, ownerSpotsOf, DOOR_OUTSIDE, amenitiesOf, Walkable, walkableOf, isWalkable
- `glances.ts`: glanceOfSeed, sippingOfSeed, glanceAt, sippingAt
- `light.ts`: browserZone, placeOfZone, lightOfDay, lightAt
- `live-states.ts`: NEW_FOR_MINUTES, isNewHire, lookStateOf, pickedDoingOf, SeenLight, walksAtLightChange, SeenAlarm, walksAtAlarmChange, lookStatesOf, deskActivity, deskPoseOf, DESK_DEPTHS, placementsOf, doingsOf, DeskMonitors, monitorsOf, PersonNames, agentWords, agentEngineWords, agentLineWords, doingWords, stateWords, workLinksOf, LIST_GROUPS, LOOK_STATE_ORDER, PHASE_WORDS, clockWords, summaryWords
- `live-view-page.tsx`: LiveViewPage
- `live-view-types.ts`: OfficePerson, LookState, Phase, Sky, Place, SunDay, Light, DeskGroup, FloorPoint, Spot, PodColumn, Desk, OwnerDesk, Layout, Facing, Pastime, SpotPastime, Exercise, IdleDoing, Seat, AmenityKind, Amenity, Amenities, FigurePose, HeadGlance, DeskActivity, Placement, RecordTitles, WorkTarget, WorkLink, FigureAnchor, StageView, OfficeStageOptions, OfficeStage, CreateOfficeStage
- `live-view.fixtures.ts`: DAY_LIGHT, NIGHT_LIGHT, ROSTER, HIRED_LONG_AGO, officePerson, rosterOf, FLOOR_SIZES, floorPeopleOf
- `nameplate.tsx`: NameplatesProps, placeNameplate, Nameplates
- `office-geometry.ts`: ArtRect, OfficeGeometry, officeGeometryOf, officeBounds, toArt
- `office-people.ts`: officePeopleOf, recordTitlesOf, personNamesOf, ShownPerson, shownPeopleOf
- `office-stage.ts`: createOfficeStage
- `pastimes.ts`: ASLEEP_AFTER_MINUTES, TURN_SHORTEST_MINUTES, TURN_LONGEST_MINUTES, PickedPastime, PICKED_PASTIMES, PastimeTurn, turnsCountFrom, pastimeTurnAt, pastimeTurnOf
- `people-list.tsx`: PeopleListProps, PeopleList
- `press-words.ts`: directLinkOf, pressWords
- `routes.fixtures.ts`: spotsOf, blockedCrossings
- `routes.ts`: RouteFloor, routeFloorOf, findTiles, routeBetween, routeLength
- `seeded.ts`: seedOf, seededRandom, pickFrom
- `stage-input.ts`: StageInputTarget, attachStageInput
- `stage-scene.ts`: SceneInput, PlacedFigure, OfficeScene
- `stage-textures.ts`: StageTextures, setArt, showArt, artSprite
- `sun.ts`: SunPosition, sunAt, zoneOffsetMinutes, localMinutes, sunDay, sunElevation, phaseAt, instantOfMinutes
- `time-chip.tsx`: TimeChip
- `use-reduced-motion.ts`: useReducedMotion, useNoHover
- `view.ts`: Framing, View, Point, FIT_MARGINS, createView, zoomLevels, scaleOf, nearestLevel, isWholeLevel, drawnLevel, frameBounds, fitView, clampView, panBy, zoomTo, zoomStep, pinchTo, figureFrame, frameFigure, resizeView, zoomPercent, canZoomIn, canZoomOut, artOrigin, toCanvas, toArtPoint
- `walkers.ts`: WALK_SPEED, PANIC_SECONDS, ALARM_SPEED, OUTSIDE, WalkPose, Walker, Sparkle, WalkerEvents, Walkers, placementKey, createWalkers
- `work-links.tsx`: workLinkOptions, WorkLinks
- Tests: figure-hit.full.test.ts, floor-plan.test.ts, glances.test.ts, light.test.ts, live-states.full.test.ts, live-view-page.test.tsx, pastimes.test.ts, routes.test.ts, sun.test.ts, view.full.test.ts, walkers.full.test.ts, walkers.test.ts

## art/

- `figures.ts`: FIGURE, F, SKINS, HAIRS, TROUSERS, SHOES, BUILDS, HAIR_STYLES, TOPS, ACCESSORIES, LAYERS, Build, HairStyle, Top, Accessory, FigureLayer, FigureLook, lookOf, figureColors, figurePaletteKey, figureShapeKey, LYING_FIGURE, FigureGrid, isLying, figureGridOf, FigureBounds, figureBoundsOf, FigureFrame, figureFrame, paintFigure, paintProp, WATERING_DROP, ArmPixel, armPixels, LegPixels, Legs, legPixels, paintTorso, paintHead, paintHairFront, paintHairBack, paintAccessory, figureShape, paintedFigure
- `floor-art.ts`: SLAB_H, BOARDS_REPEAT, Windows, windowsOf, paintFloorLayer, paintBoardsRepeat, paintSlab, SLAB_SHADOW_PAD, paintSlabShadow, paintSunPatches, paintWalls
- `furniture.ts`: monitorSlots, deskShape, screenShape, chairSeatShape, ChairBackSide, chairBackShape, sofaShape, beanbagShape, coffeeTableShape, exerciseMatShape, floorPillowShape, tvStandShape, tvScreenShape, coffeeMachineShape, waterCoolerShape, plantShape, bookshelfShape, printerShape, lampShape, MAX_NOTES, notesShape, pizzaShape, doorShape
- `iso.ts`: HALF_W, HALF_H, WALL_H, DESK_H, isoX, isoY
- `overlays.ts`: O, OVERLAY_PALETTE, OVERLAY_PALETTE_LIGHT_OUTLINE, GLYPHS, Glyph, paintGlyphs, paintedOverlay, signShape, bubbleShape, zShape, exclaimShape, alarmLightShape, tagShape, sparkleShape
- `palettes.ts`: ART_COLORS, ArtColorName, ART, ART_PALETTE, artPalette, SKY_PALETTES, paintedOfficeArt, GroupArt, GROUP_ART, AvatarTone, AVATAR_TONE_COUNT, avatarToneIndex, toneColours, avatarTone
- `pixel-grid.ts`: Palette, GridPoint, PixelGrid, ArtShape, TilePoint, IsoPen, isoPen, IsoBounds, isoShape, mix, darker, lighter, paintGrid, PaintedArt, paintedArt, forgetPaintedArt
- Tests: figures.test.ts, overlays.test.ts
