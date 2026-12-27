package com.remotefly.missioncontrol;

import android.content.Context;
import android.text.InputType;
import android.util.AttributeSet;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import com.getcapacitor.CapacitorWebView;

/**
 * The web view. A page can ask for a keyboard with numbers, but it cannot say
 * that they may be negative, and on some phones that keyboard has no minus then.
 */
public class PageView extends CapacitorWebView {

    public PageView(Context context, AttributeSet attributes) {
        super(context, attributes);
        setBackgroundColor(context.getColor(R.color.page)); // until there is a page
    }

    @Override
    public InputConnection onCreateInputConnection(EditorInfo info) {
        InputConnection connection = super.onCreateInputConnection(info);
        if ((info.inputType & InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_NUMBER) {
            info.inputType |= InputType.TYPE_NUMBER_FLAG_SIGNED;
        }
        return connection;
    }
}
