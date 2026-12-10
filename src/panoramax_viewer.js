/**
 * Panoramax button (2D)
 *
 * The button opens the Panoramax window. The window can be moved, resized,
 * minimized or made full screen, and it stays fixed over the map.
 * The pictures and the coverage points are handled by street_view_sync.js.
 */
function initPanoraMaxViewer(map) {
    var container = $('<div>').addClass('ol-control ol-unselectable osmcat-panoramax');

    var button = $('<button type="button">')
        .attr('title', 'Panoramax street pictures')
        .attr('aria-label', 'Panoramax street pictures')
        .html('<i class="fa fa-street-view"></i>');

    button.on('click', function (ev) {
        ev.preventDefault();
        if (window.streetView) window.streetView.toggleWindow('panoramax');
    });

    window.addEventListener('streetViewChanged', function (ev) {
        var detail = (ev && ev.detail) || {};
        button.toggleClass('active', !!detail.panoramax);
    });

    container.append(button);
    map.addControl(new ol.control.Control({ element: container[0] }));
}
