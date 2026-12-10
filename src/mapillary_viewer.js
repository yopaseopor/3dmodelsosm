/**
 * Mapillary button (2D)
 *
 * The button opens the Mapillary window. The window can be moved, resized,
 * minimized or made full screen, and it stays fixed over the map.
 * The pictures and the coverage points are handled by street_view_sync.js.
 */
function initMapillaryViewer(map) {
    var container = $('<div>').addClass('ol-control ol-unselectable osmcat-mapillary');

    var button = $('<button type="button">')
        .attr('title', 'Mapillary street pictures')
        .attr('aria-label', 'Mapillary street pictures')
        .html('<i class="fa fa-camera" aria-hidden="true"></i>');

    button.on('click', function (ev) {
        ev.preventDefault();
        if (window.streetView) window.streetView.toggleWindow('mapillary');
    });

    window.addEventListener('streetViewChanged', function (ev) {
        var detail = (ev && ev.detail) || {};
        button.toggleClass('active', !!detail.mapillary);
    });

    container.append(button);
    map.addControl(new ol.control.Control({ element: container[0] }));
}
